import { z } from "zod";
import { buildActionPlan, type SchemeEvaluation } from "@/lib/engine";
import type { DocumentsMap } from "@/lib/types/documents";
import type { FactKey, UserProfileFacts } from "@/lib/types/facts";
import type { SchemeRuleDocument } from "@/lib/types/rules";

/**
 * Strict separation of document availability vs verification status:
 * Checking or verbally confirming a document as "available" NEVER marks it
 * as "verified" — verification only happens through explicit consented upload
 * and backend inspection.
 */
export const DocumentAvailabilitySchema = z.enum([
  "available",
  "missing",
  "unknown",
]);
export type DocumentAvailability = z.infer<typeof DocumentAvailabilitySchema>;

export const DocumentVerificationSchema = z.enum([
  "unverified",
  "verification_pending",
  "verified",
  "rejected",
]);
export type DocumentVerification = z.infer<typeof DocumentVerificationSchema>;

export const DocumentStateSourceSchema = z.enum([
  "user_voice",
  "user_manual",
  "profile",
  "upload_verification",
]);
export type DocumentStateSource = z.infer<typeof DocumentStateSourceSchema>;

export const DocumentItemStateSchema = z.object({
  docId: z.string().min(1),
  availability: DocumentAvailabilitySchema,
  verification: DocumentVerificationSchema,
  updatedAt: z.string(),
  source: DocumentStateSourceSchema,
  fileName: z.string().max(200).optional(),
  verificationNote: z.string().max(400).optional(),
  verifiedAt: z.string().optional(),
});
export type DocumentItemState = z.infer<typeof DocumentItemStateSchema>;

export const ApplicationSchemeProgressSchema = z.object({
  schemeSlug: z.string().min(1),
  completedStepIndices: z.array(z.number().int().min(0)).default([]),
  referenceNumber: z.string().max(120).optional(),
  submissionConfirmed: z.boolean().default(false),
  updatedAt: z.string(),
});
export type ApplicationSchemeProgress = z.infer<
  typeof ApplicationSchemeProgressSchema
>;

export const WorkflowPhaseSchema = z.enum([
  "discovery",
  "document_collection",
  "application_guidance",
]);
export type WorkflowPhase = z.infer<typeof WorkflowPhaseSchema>;

export const CopilotWorkflowStateSchema = z.object({
  phase: WorkflowPhaseSchema.default("discovery"),
  selectedSchemeSlug: z.string().nullable().default(null),
  /** Keyed by canonical docId so confirmed docs are reused across schemes. */
  documentStates: z.record(z.string(), DocumentItemStateSchema).default({}),
  /** Per-scheme application progress so switching schemes keeps separate state. */
  applicationProgressByScheme: z
    .record(z.string(), ApplicationSchemeProgressSchema)
    .default({}),
  /** Set when the user gave an ambiguous answer ("I think I have it") for a doc. */
  pendingClarificationDocId: z.string().nullable().default(null),
  /** Tracks which document the AI most recently asked the user about. */
  activeQuestionDocId: z.string().nullable().default(null),
  lastUpdatedAt: z.string().default(() => new Date().toISOString()),
});
export type CopilotWorkflowState = z.infer<typeof CopilotWorkflowStateSchema>;

export interface SchemeChecklistItem {
  docId: string;
  name: string;
  factKey: string;
  isStepZero: boolean;
  estimatedDays: number;
  mode: "online_only" | "hybrid" | "in_person_required";
  modeLabel: string;
  portalUrl: string;
  startByDate?: string;
  availability: DocumentAvailability;
  verification: DocumentVerification;
  fileName?: string;
  verificationNote?: string;
  verifiedAt?: string;
  /** True when the AI is currently asking about or clarifying this document. */
  isActiveQuestion: boolean;
}

export interface SchemeChecklistSummary {
  schemeSlug: string;
  schemeName: string;
  items: SchemeChecklistItem[];
  availableCount: number;
  missingCount: number;
  unknownCount: number;
  verifiedCount: number;
  rejectedCount: number;
  totalCount: number;
  allRequiredAvailable: boolean;
  allRequiredVerified: boolean;
  nextUnconfirmedDocId: string | null;
  criticalPathDays: number;
}

export type CopilotUiAction =
  | {
      type: "show_scheme_cards";
      eligibleSlugs: string[];
      nearMatchSlugs: string[];
    }
  | {
      type: "show_document_checklist";
      schemeSlug: string;
      highlightDocId?: string | null;
    }
  | {
      type: "ask_document_clarification";
      schemeSlug: string;
      docId: string;
      docName: string;
    }
  | {
      type: "show_application_guide";
      schemeSlug: string;
    };

/**
 * Boolean fact keys in `UserProfileFacts` that directly indicate document
 * availability (never verification!).
 */
const DOC_BOOLEAN_FACT_KEYS: Partial<Record<string, FactKey>> = {
  aadhaar_card: "has_aadhaar",
  aadhaar_bank_seeding: "has_aadhaar_bank_seeded",
  disability_certificate: "has_disability_certificate",
  udid_card: "has_udid_card",
  ration_card: "has_ration_card",
  income_certificate: "has_income_certificate",
  domicile_certificate: "has_domicile_certificate",
  caste_certificate: "has_caste_certificate",
};

export function createEmptyWorkflowState(
  nowIso: string = new Date().toISOString()
): CopilotWorkflowState {
  return {
    phase: "discovery",
    selectedSchemeSlug: null,
    documentStates: {},
    applicationProgressByScheme: {},
    pendingClarificationDocId: null,
    activeQuestionDocId: null,
    lastUpdatedAt: nowIso,
  };
}

/**
 * Safely hydrates `CopilotWorkflowState` from `Session.evaluationSnapshotJson`
 * and seeds availability (strictly `verification: "unverified"`) from any
 * boolean `has_*` facts already confirmed in the user's profile/session.
 */
export function hydrateWorkflowState(
  evaluationSnapshotJson: unknown,
  facts: Readonly<UserProfileFacts>,
  nowIso: string = new Date().toISOString()
): CopilotWorkflowState {
  let base = createEmptyWorkflowState(nowIso);

  if (
    evaluationSnapshotJson &&
    typeof evaluationSnapshotJson === "object" &&
    !Array.isArray(evaluationSnapshotJson)
  ) {
    const rawWorkflow = (evaluationSnapshotJson as { workflow?: unknown })
      .workflow;
    const parsed = CopilotWorkflowStateSchema.safeParse(rawWorkflow);
    if (parsed.success) {
      base = parsed.data;
    }
  }

  const nextDocs: Record<string, DocumentItemState> = { ...base.documentStates };
  for (const [docId, factKey] of Object.entries(DOC_BOOLEAN_FACT_KEYS)) {
    if (!factKey) continue;
    const val = facts[factKey];
    if (typeof val !== "boolean") continue;
    const existing = nextDocs[docId];
    if (!existing) {
      nextDocs[docId] = {
        docId,
        availability: val ? "available" : "missing",
        // Availability from facts/profile NEVER implies verified document.
        verification: "unverified",
        updatedAt: nowIso,
        source: "profile",
      };
    } else if (existing.availability === "unknown") {
      nextDocs[docId] = {
        ...existing,
        availability: val ? "available" : "missing",
        updatedAt: nowIso,
      };
    }
  }

  return {
    ...base,
    documentStates: nextDocs,
  };
}

/**
 * Applies availability updates for one or more documents while preserving
 * existing verification state (or resetting verified state if marked missing).
 */
export function applyDocumentAvailabilityUpdates(
  workflow: CopilotWorkflowState,
  updates: readonly {
    docId: string;
    availability: DocumentAvailability;
  }[],
  source: DocumentStateSource,
  nowIso: string = new Date().toISOString()
): {
  workflow: CopilotWorkflowState;
  factPatch: Partial<UserProfileFacts>;
} {
  if (updates.length === 0) {
    return { workflow, factPatch: {} };
  }

  const nextDocs: Record<string, DocumentItemState> = {
    ...workflow.documentStates,
  };
  const factPatch: Partial<UserProfileFacts> = {};

  let pendingClarificationDocId = workflow.pendingClarificationDocId;

  for (const upd of updates) {
    const prev = nextDocs[upd.docId];
    const nextVerification: DocumentVerification =
      upd.availability === "missing"
        ? "unverified"
        : prev?.verification ?? "unverified";

    nextDocs[upd.docId] = {
      docId: upd.docId,
      availability: upd.availability,
      // Explicitly preserve separate availability vs verification!
      verification: nextVerification,
      updatedAt: nowIso,
      source,
      ...(prev?.fileName && upd.availability !== "missing"
        ? { fileName: prev.fileName }
        : {}),
      ...(prev?.verificationNote && upd.availability !== "missing"
        ? { verificationNote: prev.verificationNote }
        : {}),
      ...(prev?.verifiedAt && upd.availability !== "missing"
        ? { verifiedAt: prev.verifiedAt }
        : {}),
    };

    if (pendingClarificationDocId === upd.docId) {
      pendingClarificationDocId = null;
    }

    const mappedFactKey = DOC_BOOLEAN_FACT_KEYS[upd.docId];
    if (mappedFactKey && upd.availability !== "unknown") {
      (factPatch as Record<string, unknown>)[mappedFactKey] =
        upd.availability === "available";
    }
  }

  return {
    workflow: {
      ...workflow,
      documentStates: nextDocs,
      pendingClarificationDocId,
      lastUpdatedAt: nowIso,
    },
    factPatch,
  };
}

/**
 * Applies an explicit document verification result produced by the backend
 * document verification endpoint.
 */
export function applyDocumentVerificationResult(
  workflow: CopilotWorkflowState,
  input: {
    docId: string;
    verification: DocumentVerification;
    fileName?: string;
    verificationNote?: string;
  },
  nowIso: string = new Date().toISOString()
): CopilotWorkflowState {
  const prev = workflow.documentStates[input.docId];
  const nextAvailability: DocumentAvailability =
    input.verification === "verified" ||
    input.verification === "verification_pending"
      ? "available"
      : prev?.availability ?? "available";

  return {
    ...workflow,
    documentStates: {
      ...workflow.documentStates,
      [input.docId]: {
        docId: input.docId,
        availability: nextAvailability,
        verification: input.verification,
        updatedAt: nowIso,
        source: "upload_verification",
        ...(input.fileName ? { fileName: input.fileName } : {}),
        ...(input.verificationNote
          ? { verificationNote: input.verificationNote }
          : {}),
        ...(input.verification === "verified" ? { verifiedAt: nowIso } : {}),
      },
    },
    pendingClarificationDocId:
      workflow.pendingClarificationDocId === input.docId
        ? null
        : workflow.pendingClarificationDocId,
    lastUpdatedAt: nowIso,
  };
}

/**
 * Builds the deterministic, prerequisite-ordered document checklist for the
 * selected scheme using `buildActionPlan()` (Kahn topological DAG order),
 * overlaid with persistent cross-scheme document availability & verification.
 */
export function buildSchemeChecklist(
  scheme: Readonly<SchemeRuleDocument>,
  workflow: Readonly<CopilotWorkflowState>,
  facts: Readonly<UserProfileFacts>,
  docs: Readonly<DocumentsMap>,
  today: Date = new Date()
): SchemeChecklistSummary {
  const plan = buildActionPlan(scheme, facts, docs, today);
  const docSteps = plan.steps.filter((step) => step.docId !== "submit_application");

  let availableCount = 0;
  let missingCount = 0;
  let unknownCount = 0;
  let verifiedCount = 0;
  let rejectedCount = 0;

  const items: SchemeChecklistItem[] = docSteps.map((step) => {
    const docNode = docs[step.docId];
    const stored = workflow.documentStates[step.docId];
    const availability: DocumentAvailability =
      stored?.availability ??
      (step.status === "completed" ? "available" : "unknown");
    const verification: DocumentVerification =
      stored?.verification ?? "unverified";

    if (availability === "available") availableCount += 1;
    else if (availability === "missing") missingCount += 1;
    else unknownCount += 1;

    if (verification === "verified") verifiedCount += 1;
    else if (verification === "rejected") rejectedCount += 1;

    return {
      docId: step.docId,
      name: docNode?.name ?? step.name,
      factKey: docNode?.factKey ?? "",
      isStepZero: step.isStepZero,
      estimatedDays: step.estimatedDays,
      mode: step.mode,
      modeLabel: docNode?.modeLabel ?? "",
      portalUrl: step.portalUrl,
      ...(step.startByDate ? { startByDate: step.startByDate } : {}),
      availability,
      verification,
      ...(stored?.fileName ? { fileName: stored.fileName } : {}),
      ...(stored?.verificationNote
        ? { verificationNote: stored.verificationNote }
        : {}),
      ...(stored?.verifiedAt ? { verifiedAt: stored.verifiedAt } : {}),
      isActiveQuestion:
        workflow.pendingClarificationDocId === step.docId ||
        workflow.activeQuestionDocId === step.docId,
    };
  });

  const nextUnconfirmed =
    items.find((item) => item.availability === "unknown") ?? null;

  return {
    schemeSlug: scheme.slug,
    schemeName: scheme.name,
    items,
    availableCount,
    missingCount,
    unknownCount,
    verifiedCount,
    rejectedCount,
    totalCount: items.length,
    allRequiredAvailable:
      items.length > 0 && items.every((item) => item.availability === "available"),
    allRequiredVerified:
      items.length > 0 && items.every((item) => item.verification === "verified"),
    nextUnconfirmedDocId: nextUnconfirmed?.docId ?? null,
    criticalPathDays: plan.criticalPathDays,
  };
}

/**
 * Updates per-scheme application preparation progress (step toggles or
 * user-confirmed reference number). Never sets `submissionConfirmed` unless
 * explicitly provided by the user.
 */
export function updateApplicationProgress(
  workflow: CopilotWorkflowState,
  update: {
    schemeSlug: string;
    stepIndex?: number;
    completed?: boolean;
    referenceNumber?: string;
    submissionConfirmed?: boolean;
  },
  nowIso: string = new Date().toISOString()
): CopilotWorkflowState {
  const existing = workflow.applicationProgressByScheme[update.schemeSlug] ?? {
    schemeSlug: update.schemeSlug,
    completedStepIndices: [],
    submissionConfirmed: false,
    updatedAt: nowIso,
  };

  let completedStepIndices = [...existing.completedStepIndices];
  if (typeof update.stepIndex === "number" && update.stepIndex >= 0) {
    const set = new Set(completedStepIndices);
    if (update.completed) set.add(update.stepIndex);
    else set.delete(update.stepIndex);
    completedStepIndices = Array.from(set).sort((a, b) => a - b);
  }

  const nextEntry: ApplicationSchemeProgress = {
    schemeSlug: update.schemeSlug,
    completedStepIndices,
    ...(update.referenceNumber !== undefined
      ? { referenceNumber: update.referenceNumber.trim() || undefined }
      : existing.referenceNumber
        ? { referenceNumber: existing.referenceNumber }
        : {}),
    submissionConfirmed:
      update.submissionConfirmed !== undefined
        ? update.submissionConfirmed
        : existing.submissionConfirmed,
    updatedAt: nowIso,
  };

  return {
    ...workflow,
    applicationProgressByScheme: {
      ...workflow.applicationProgressByScheme,
      [update.schemeSlug]: nextEntry,
    },
    lastUpdatedAt: nowIso,
  };
}

/**
 * Computes deterministic structured `CopilotUiAction[]` so the frontend renders
 * exact inline cards/checklists/guides without ever parsing raw LLM prose.
 */
export function computeUiActions(input: {
  workflow: CopilotWorkflowState;
  schemes: readonly SchemeEvaluation[];
  checklist: SchemeChecklistSummary | null;
  showSchemeCards: boolean;
}): CopilotUiAction[] {
  const actions: CopilotUiAction[] = [];

  if (input.showSchemeCards) {
    const eligibleSlugs = input.schemes
      .filter((s) => s.verdict === "ELIGIBLE")
      .map((s) => s.slug);
    const nearMatchSlugs = input.schemes
      .filter((s) => s.verdict === "INSUFFICIENT_INFO")
      .slice(0, 3)
      .map((s) => s.slug);

    if (eligibleSlugs.length > 0 || nearMatchSlugs.length > 0) {
      actions.push({
        type: "show_scheme_cards",
        eligibleSlugs,
        nearMatchSlugs,
      });
    }
  }

  if (input.workflow.selectedSchemeSlug && input.checklist) {
    if (input.workflow.pendingClarificationDocId) {
      const target = input.checklist.items.find(
        (item) => item.docId === input.workflow.pendingClarificationDocId
      );
      if (target) {
        actions.push({
          type: "ask_document_clarification",
          schemeSlug: input.workflow.selectedSchemeSlug,
          docId: target.docId,
          docName: target.name,
        });
      }
    }

    if (
      input.workflow.phase === "document_collection" ||
      input.workflow.phase === "application_guidance"
    ) {
      actions.push({
        type: "show_document_checklist",
        schemeSlug: input.workflow.selectedSchemeSlug,
        highlightDocId:
          input.workflow.pendingClarificationDocId ??
          input.workflow.activeQuestionDocId ??
          input.checklist.nextUnconfirmedDocId,
      });
    }

    if (
      input.workflow.phase === "application_guidance" ||
      input.checklist.allRequiredAvailable
    ) {
      actions.push({
        type: "show_application_guide",
        schemeSlug: input.workflow.selectedSchemeSlug,
      });
    }
  }

  return actions;
}
