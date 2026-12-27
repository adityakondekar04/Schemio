import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Prisma } from "@prisma/client";
import { getSessionUser } from "@/lib/auth/session";
import {
  ALLOWED_DOCUMENT_MIMES,
  inspectDocumentMagicBytes,
  MAX_DOCUMENT_FILE_BYTES,
} from "@/lib/chat/document-verify";
import { hydrateChatState } from "@/lib/chat/state";
import {
  applyDocumentVerificationResult,
  buildSchemeChecklist,
  createEmptyWorkflowState,
  type DocumentVerification,
} from "@/lib/chat/workflow";
import { withAdvisoryLock } from "@/lib/db/locks";
import { fail, getClientIp, ok } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { limit } from "@/lib/rate-limit";
import { getActiveSchemes, getDocumentDag } from "@/lib/schemes/repository";
import {
  createSchemeRuleDocumentSchema,
  type SchemeRuleDocument,
} from "@/lib/types/rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function loadFallbackActiveSchemes(): SchemeRuleDocument[] {
  const docs = getDocumentDag();
  const schema = createSchemeRuleDocumentSchema(new Set(Object.keys(docs)));
  const dir = path.resolve(process.cwd(), "src/data/schemes");
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort();
  return files
    .map((file) => schema.parse(JSON.parse(readFileSync(path.join(dir, file), "utf8"))))
    .filter((s) => s.metadata?.isDemo !== true && !s.tags.includes("demo-unpublished"));
}

async function resolveActiveSchemes(): Promise<SchemeRuleDocument[]> {
  try {
    const records = await getActiveSchemes({ includeDemo: false });
    if (records.length > 0) return records.map((r) => r.doc);
  } catch {
    // Fallback to validated local corpus
  }
  return loadFallbackActiveSchemes();
}

/**
 * POST /api/chat/document/verify
 * Consented document format & integrity verification endpoint.
 * Explicitly requires `consent=true`, validates file size, MIME, and binary
 * magic bytes, and persists the resulting verification state (`verified` or
 * `rejected`) strictly separated from self-reported availability.
 */
export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rate = limit(`doc-verify:${ip}`, 15, 60_000);
  if (!rate.allowed) {
    return fail(
      "RATE_LIMITED",
      "Too many document verification attempts. Please wait a moment.",
      429,
      { headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return fail("INVALID_BODY", "Expected multipart/form-data upload.", 400);
  }

  const sessionId = String(formData.get("sessionId") ?? "").trim();
  const docId = String(formData.get("docId") ?? "").trim();
  const consent = String(formData.get("consent") ?? "").trim().toLowerCase();
  const file = formData.get("file");

  if (!sessionId || !UUID_RE.test(sessionId)) {
    return fail("INVALID_SESSION_ID", "Valid sessionId is required.", 400);
  }

  if (consent !== "true") {
    return fail(
      "CONSENT_REQUIRED",
      "Explicit user consent is required before inspecting a document.",
      400
    );
  }

  const docs = getDocumentDag();
  const docNode = docs[docId];
  if (!docNode) {
    return fail("UNKNOWN_DOCUMENT", `Unknown document id "${docId}".`, 400);
  }

  if (!(file instanceof File)) {
    return fail("MISSING_FILE", "Please attach a PDF or image file.", 400);
  }

  if (file.size > MAX_DOCUMENT_FILE_BYTES) {
    return fail(
      "FILE_TOO_LARGE",
      "Document file must be 5 MB or smaller.",
      413
    );
  }

  const sessionRow = await prisma.session.findUnique({
    where: { id: sessionId },
    select: { id: true, userId: true },
  });

  if (!sessionRow) {
    return fail("SESSION_NOT_FOUND", "Chat session not found.", 404);
  }

  if (sessionRow.userId) {
    const user = await getSessionUser();
    if (!user) {
      return fail("UNAUTHORIZED", "Authentication required.", 401);
    }
    if (user.id !== sessionRow.userId) {
      return fail("FORBIDDEN", "You do not have access to this session.", 403);
    }
  }

  const declaredMime = (file.type || "").toLowerCase();
  const rawBuffer = new Uint8Array(await file.arrayBuffer());
  const inspection = inspectDocumentMagicBytes(rawBuffer, declaredMime);

  let verification: DocumentVerification;
  let verificationNote: string;

  if (
    declaredMime &&
    !ALLOWED_DOCUMENT_MIMES.has(declaredMime) &&
    !inspection.valid
  ) {
    verification = "rejected";
    verificationNote =
      "Unsupported file type. Upload a clear PDF, JPG, PNG, or WEBP copy of your document.";
  } else if (!inspection.valid) {
    verification = "rejected";
    verificationNote =
      inspection.reason ??
      "Could not validate file integrity. Please re-upload a clear PDF or photo.";
  } else {
    verification = "verified";
    verificationNote = `${inspection.detectedFormat} file format and integrity verified (${Math.max(
      1,
      Math.round(file.size / 1024)
    )} KB). Final official verification happens on the government portal.`;
  }

  const safeFileName = (file.name || `${docId}.pdf`).slice(0, 140);
  const activeSchemes = await resolveActiveSchemes();

  const updated = await withAdvisoryLock("chat_sessions", sessionId, async (tx) => {
    const locked = await tx.session.findUniqueOrThrow({
      where: { id: sessionId },
      select: {
        id: true,
        language: true,
        caregiverMode: true,
        factsJson: true,
        provenanceJson: true,
        messagesJson: true,
        evaluationSnapshotJson: true,
      },
    });

    const nowIso = new Date().toISOString();
    const state = hydrateChatState(locked);
    const nextWorkflow = applyDocumentVerificationResult(
      state.workflow ?? createEmptyWorkflowState(nowIso),
      {
        docId,
        verification,
        fileName: safeFileName,
        verificationNote,
      },
      nowIso
    );

    const existingSnapshot =
      locked.evaluationSnapshotJson &&
      typeof locked.evaluationSnapshotJson === "object" &&
      !Array.isArray(locked.evaluationSnapshotJson)
        ? (locked.evaluationSnapshotJson as Record<string, unknown>)
        : {};

    const nextSnapshot = {
      ...existingSnapshot,
      workflow: nextWorkflow,
      updatedAt: nowIso,
    };

    await tx.session.update({
      where: { id: sessionId },
      data: {
        evaluationSnapshotJson: nextSnapshot as unknown as Prisma.InputJsonValue,
      },
    });

    const selectedScheme = nextWorkflow.selectedSchemeSlug
      ? activeSchemes.find((s) => s.slug === nextWorkflow.selectedSchemeSlug)
      : undefined;

    const checklist = selectedScheme
      ? buildSchemeChecklist(
          selectedScheme,
          nextWorkflow,
          state.facts,
          docs,
          new Date(nowIso)
        )
      : null;

    return {
      workflow: nextWorkflow,
      checklist,
    };
  });

  return ok({
    sessionId,
    docId,
    docName: docNode.name,
    verification,
    verificationNote,
    fileName: safeFileName,
    workflow: updated.workflow,
    ...(updated.checklist ? { checklist: updated.checklist } : {}),
  });
}
