import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import rawQuestions from "@/data/questions.json";
import { getSessionUser } from "@/lib/auth/session";
import { computeReadyForReview } from "@/lib/chat/merge";
import {
  getSessionStarter,
  hydrateChatState,
  seedFactsFromUserProfile,
} from "@/lib/chat/state";
import {
  buildSchemeChecklist,
  createEmptyWorkflowState,
} from "@/lib/chat/workflow";
import {
  evaluateSchemes,
  findPivots,
  formatQuestionForDisplay,
  selectNextQuestions,
} from "@/lib/engine";
import { fail, ok, parseBody } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { getSchemeGuide } from "@/lib/schemes/guides";
import { getActiveSchemes, getDocumentDag } from "@/lib/schemes/repository";
import { QuestionsMapSchema } from "@/lib/types/questions";
import {
  createSchemeRuleDocumentSchema,
  type SchemeRuleDocument,
} from "@/lib/types/rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function loadFallbackSchemes(): SchemeRuleDocument[] {
  const docs = getDocumentDag();
  const schema = createSchemeRuleDocumentSchema(new Set(Object.keys(docs)));
  const dir = path.resolve(process.cwd(), "src/data/schemes");
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort();
  const out: SchemeRuleDocument[] = [];
  for (const file of files) {
    const raw = JSON.parse(readFileSync(path.join(dir, file), "utf8"));
    const parsed = schema.parse(raw);
    if (
      parsed.metadata?.isDemo === true ||
      parsed.tags.includes("demo-unpublished")
    ) {
      continue;
    }
    out.push(parsed);
  }
  return out;
}

async function resolveSchemesForSeed(): Promise<SchemeRuleDocument[]> {
  try {
    const records = await getActiveSchemes({ includeDemo: false });
    if (records.length > 0) return records.map((r) => r.doc);
  } catch {
    // Fallback to validated corpus
  }
  return loadFallbackSchemes();
}

const CreateSessionSchema = z.object({
  language: z.enum(["en", "hi", "mr"]).optional().default("en"),
  caregiverMode: z.boolean().optional().default(false),
});

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * POST /api/chat/session
 * Creates a new Co-Pilot conversation session in Neon Postgres, seeding
 * verified facts from the signed-in user's profile (when authenticated).
 */
export async function POST(req: Request) {
  const parsed = await parseBody(req, CreateSessionSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { language, caregiverMode } = parsed.data;
  const user = await getSessionUser();
  const nowIso = new Date().toISOString();

  let seededFacts: Record<string, unknown> = {};
  let seededProvenance: Record<string, unknown> = {};

  if (user) {
    const profileRow = await prisma.userProfile.findUnique({
      where: { userId: user.id },
      select: { profileJson: true },
    });
    if (profileRow?.profileJson) {
      const seeded = seedFactsFromUserProfile(profileRow.profileJson, nowIso);
      seededFacts = seeded.facts;
      seededProvenance = seeded.provenance;
    }
  }

  let initialSchemes: ReturnType<typeof evaluateSchemes> = [];
  let initialPivots: ReturnType<typeof findPivots> = [];
  let initialNextQuestion: {
    fact: string;
    prompt: string;
    chips: { label: string; value: string | number | boolean }[];
    why: string;
  } | null = null;
  let initialReadyForReview = false;

  if (Object.keys(seededFacts).length > 0) {
    try {
      const activeSchemes = await resolveSchemesForSeed();
      initialSchemes = evaluateSchemes(seededFacts, activeSchemes);
      initialPivots = findPivots(initialSchemes, activeSchemes);
      initialReadyForReview = computeReadyForReview(initialSchemes, [], false);
      const questions = QuestionsMapSchema.parse(rawQuestions);
      const [selected] = selectNextQuestions(
        initialSchemes,
        activeSchemes,
        questions,
        { max: 1, asked: [] }
      );
      if (selected && !initialReadyForReview) {
        const formatted = formatQuestionForDisplay(selected, activeSchemes, {
          language,
          caregiverMode,
        });
        initialNextQuestion = {
          fact: formatted.fact,
          prompt: formatted.prompt,
          chips: formatted.chips,
          why: formatted.whyText,
        };
      }
    } catch {
      // Non-fatal: still create session even if pre-evaluation fails
    }
  }

  const initialSnapshot = {
    asked: [],
    schemes: initialSchemes,
    pivots: initialPivots,
    nextQuestion: initialNextQuestion,
    readyForReview: initialReadyForReview,
    updatedAt: nowIso,
  };

  const created = await prisma.session.create({
    data: {
      userId: user?.id ?? null,
      language,
      caregiverMode,
      factsJson: seededFacts as Prisma.InputJsonValue,
      provenanceJson: seededProvenance as Prisma.InputJsonValue,
      messagesJson: [] as Prisma.InputJsonValue,
      evaluationSnapshotJson: initialSnapshot as unknown as Prisma.InputJsonValue,
      status: "active",
    },
    select: {
      id: true,
      language: true,
      caregiverMode: true,
      createdAt: true,
    },
  });

  const starter = getSessionStarter(language, caregiverMode);

  return ok(
    {
      sessionId: created.id,
      language,
      caregiverMode,
      initialPrompt: starter.initialPrompt,
      quickChips: starter.quickChips,
      seededFacts,
      provenance: seededProvenance,
      evaluationSnapshot: initialSnapshot,
    },
    { status: 201 }
  );
}

/**
 * GET /api/chat/session?id=<uuid>
 * Loads an existing Co-Pilot session (enforcing user ownership when set).
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const sessionId = searchParams.get("id")?.trim();

  if (!sessionId || !UUID_RE.test(sessionId)) {
    return fail("INVALID_SESSION_ID", "Query parameter `id` must be a valid UUID.", 400);
  }

  const session = await prisma.session.findUnique({
    where: { id: sessionId },
    select: {
      id: true,
      userId: true,
      language: true,
      caregiverMode: true,
      factsJson: true,
      provenanceJson: true,
      messagesJson: true,
      evaluationSnapshotJson: true,
      status: true,
      updatedAt: true,
    },
  });

  if (!session) {
    return fail("SESSION_NOT_FOUND", "Chat session not found.", 404);
  }

  if (session.userId) {
    const user = await getSessionUser();
    if (!user) {
      return fail("UNAUTHORIZED", "Authentication required to access this session.", 401);
    }
    if (user.id !== session.userId) {
      return fail("FORBIDDEN", "You do not have access to this chat session.", 403);
    }
  }

  const state = hydrateChatState(session);
  const starter = getSessionStarter(state.language, state.caregiverMode);
  const workflow = state.workflow ?? createEmptyWorkflowState();

  let checklist = null;
  let selectedSchemeGuide = null;
  if (workflow.selectedSchemeSlug) {
    try {
      const schemes = await resolveSchemesForSeed();
      const selectedScheme = schemes.find(
        (s) => s.slug === workflow.selectedSchemeSlug
      );
      if (selectedScheme) {
        const docs = getDocumentDag();
        checklist = buildSchemeChecklist(
          selectedScheme,
          workflow,
          state.facts,
          docs
        );
        selectedSchemeGuide = getSchemeGuide(selectedScheme);
      }
    } catch {
      // Non-fatal: session still loads even if checklist hydration fails
    }
  }

  return ok({
    sessionId: session.id,
    status: session.status,
    language: state.language,
    caregiverMode: state.caregiverMode,
    facts: state.facts,
    provenance: state.provenance,
    messages: state.messages,
    asked: state.asked,
    workflow,
    ...(checklist ? { checklist } : {}),
    ...(selectedSchemeGuide ? { selectedSchemeGuide } : {}),
    evaluationSnapshot: session.evaluationSnapshotJson,
    initialPrompt: starter.initialPrompt,
    quickChips: starter.quickChips,
    updatedAt: session.updatedAt.toISOString(),
  });
}
