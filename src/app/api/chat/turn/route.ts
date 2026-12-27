import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import rawQuestions from "@/data/questions.json";
import {
  buildDeterministicGroundedReply,
  extractFactsFromMessage,
  ExtractionProviderError,
  generateGroundedReply,
  type NeedsConfirmationItem,
} from "@/lib/ai/qwen";
import { extractDocumentIntents } from "@/lib/ai/document-nlu";
import { mergeProfilePatch, type StoredPreferences } from "@/lib/auth/schemas";
import { getSessionUser } from "@/lib/auth/session";
import { computeReadyForReview, mergeFacts } from "@/lib/chat/merge";
import {
  hydrateChatState,
  seedFactsFromUserProfile,
  trimMessages,
  type ChatMessage,
} from "@/lib/chat/state";
import {
  applyDocumentAvailabilityUpdates,
  buildSchemeChecklist,
  computeUiActions,
  createEmptyWorkflowState,
  DocumentAvailabilitySchema,
  updateApplicationProgress,
  WorkflowPhaseSchema,
  type CopilotUiAction,
  type CopilotWorkflowState,
  type SchemeChecklistSummary,
} from "@/lib/chat/workflow";
import { withAdvisoryLock } from "@/lib/db/locks";
import {
  evaluateSchemes,
  findPivots,
  formatQuestionForDisplay,
  selectNextQuestions,
} from "@/lib/engine";
import { factsToProfilePatch } from "@/lib/facts/factsToProfile";
import { fail, getClientIp, ok, parseBody } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { limit } from "@/lib/rate-limit";
import { getSchemeGuide } from "@/lib/schemes/guides";
import { getActiveSchemes, getDocumentDag } from "@/lib/schemes/repository";
import type { SchemeGuide } from "@/lib/types/guides";
import {
  UserProfileFactsSchema,
  VALID_FACT_KEYS,
  type FactKey,
  type UserProfileFacts,
} from "@/lib/types/facts";
import { QuestionsMapSchema, type QuestionsMap } from "@/lib/types/questions";
import {
  createSchemeRuleDocumentSchema,
  type SchemeRuleDocument,
} from "@/lib/types/rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TURNS_PER_MINUTE_LIMIT = 20;
const RATE_WINDOW_MS = 60_000;

const ChatTurnSchema = z
  .object({
    sessionId: z.string().uuid("sessionId must be a valid UUID."),
    message: z
      .string()
      .trim()
      .min(1, "message cannot be empty.")
      .max(2000, "message must be 2000 characters or fewer.")
      .optional(),
    directFactPatch: UserProfileFactsSchema.optional(),
    chipLabel: z.string().trim().min(1).max(200).optional(),
    detailLevel: z.enum(["quick", "deep"]).optional(),
    removeFacts: z.array(z.string().trim().min(1)).max(30).optional(),
    skipFact: z.string().trim().min(1).optional(),
    language: z.enum(["en", "hi", "mr"]).optional(),
    caregiverMode: z.boolean().optional(),
    verified: z.boolean().optional(),
    requestReview: z.boolean().optional(),
    selectSchemeSlug: z.string().trim().min(1).max(120).nullable().optional(),
    workflowPhase: WorkflowPhaseSchema.optional(),
    documentUpdates: z
      .array(
        z.object({
          docId: z.string().trim().min(1).max(80),
          availability: DocumentAvailabilitySchema,
        })
      )
      .max(25)
      .optional(),
    applicationStepUpdate: z
      .object({
        schemeSlug: z.string().trim().min(1).max(120),
        stepIndex: z.number().int().min(0).max(50),
        completed: z.boolean(),
      })
      .optional(),
    applicationReference: z
      .object({
        schemeSlug: z.string().trim().min(1).max(120),
        referenceNumber: z.string().trim().max(120),
        confirmed: z.boolean(),
      })
      .optional(),
  })
  .refine(
    (data) =>
      Boolean(data.message) ||
      (data.directFactPatch !== undefined &&
        Object.keys(data.directFactPatch).length > 0) ||
      (data.removeFacts !== undefined && data.removeFacts.length > 0) ||
      Boolean(data.skipFact) ||
      data.language !== undefined ||
      data.caregiverMode !== undefined ||
      data.requestReview === true ||
      data.selectSchemeSlug !== undefined ||
      data.workflowPhase !== undefined ||
      (data.documentUpdates !== undefined && data.documentUpdates.length > 0) ||
      data.applicationStepUpdate !== undefined ||
      data.applicationReference !== undefined,
    {
      message:
        "Provide at least one turn action (`message`, `directFactPatch`, `removeFacts`, `skipFact`, `language`, `caregiverMode`, `requestReview`, `selectSchemeSlug`, `documentUpdates`, `applicationStepUpdate`, or `applicationReference`).",
    }
  );

let cachedQuestions: QuestionsMap | null = null;
function getQuestionBank(): QuestionsMap {
  if (!cachedQuestions) {
    cachedQuestions = QuestionsMapSchema.parse(rawQuestions);
  }
  return cachedQuestions;
}

function loadFallbackActiveSchemes(): SchemeRuleDocument[] {
  const docs = getDocumentDag();
  const schema = createSchemeRuleDocumentSchema(new Set(Object.keys(docs)));
  const dir = path.resolve(process.cwd(), "src/data/schemes");
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort();

  const schemes: SchemeRuleDocument[] = [];
  for (const file of files) {
    const raw = JSON.parse(readFileSync(path.join(dir, file), "utf8"));
    const parsed = schema.parse(raw);
    if (
      parsed.metadata?.isDemo === true ||
      parsed.tags.includes("demo-unpublished")
    ) {
      continue;
    }
    schemes.push(parsed);
  }
  return schemes;
}

async function resolveActiveSchemes(): Promise<SchemeRuleDocument[]> {
  try {
    const records = await getActiveSchemes({ includeDemo: false });
    if (records.length > 0) {
      return records.map((r) => r.doc);
    }
  } catch {
    // Fall back to validated corpus if DB schemes haven't been seeded yet.
  }
  return loadFallbackActiveSchemes();
}

function buildReviewReadyMessage(language: "en" | "hi" | "mr"): string {
  switch (language) {
    case "hi":
      return "मैंने आपके विवरण के आधार पर पात्रता जाँच पूरी कर ली है। कृपया नीचे अपने तथ्यों की समीक्षा और पुष्टि करें।";
    case "mr":
      return "मी तुमच्या माहितीच्या आधारे पात्रता तपासणी पूर्ण केली आहे. कृपया खालील माहिती तपासून पुष्टी करा.";
    default:
      return "I have evaluated official scheme rules with your current details. Please review and confirm your facts below to generate your verified action plan.";
  }
}

/**
 * POST /api/chat/turn
 * Runs Qwen/mock NLU extraction, merges facts with strict provenance precedence
 * under a per-session PostgreSQL advisory lock, evaluates schemes via the
 * deterministic Shift 03 engine, and selects the next highest-info-gain question.
 */
export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rate = limit(`chat-turn:${ip}`, TURNS_PER_MINUTE_LIMIT, RATE_WINDOW_MS);
  if (!rate.allowed) {
    return fail(
      "RATE_LIMITED",
      "Too many chat turns. Please wait a moment and try again.",
      429,
      {
        headers: {
          "Retry-After": String(rate.retryAfterSeconds),
        },
      }
    );
  }

  const parsed = await parseBody(req, ChatTurnSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const {
    sessionId,
    message,
    directFactPatch,
    chipLabel,
    detailLevel,
    removeFacts,
    skipFact,
    language,
    caregiverMode,
    verified,
    requestReview,
    selectSchemeSlug,
    workflowPhase,
    documentUpdates,
    applicationStepUpdate,
    applicationReference,
  } = parsed.data;

  // 1. Pre-load session & verify ownership before invoking external NLU
  const initialSession = await prisma.session.findUnique({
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
    },
  });

  if (!initialSession) {
    return fail("SESSION_NOT_FOUND", "Chat session not found.", 404);
  }

  let authenticatedUserId: string | null = null;
  let profileName: string | undefined;
  let savedProfileFacts: UserProfileFacts = {};
  let savedProfileProvenance: Record<string, unknown> = {};

  if (initialSession.userId) {
    const user = await getSessionUser();
    if (!user) {
      return fail(
        "UNAUTHORIZED",
        "Authentication required to continue this session.",
        401
      );
    }
    if (user.id !== initialSession.userId) {
      return fail(
        "FORBIDDEN",
        "You do not have access to this chat session.",
        403
      );
    }
    authenticatedUserId = user.id;
    profileName = user.name;
  }

  // Load latest saved user profile memory (when authenticated) so edits made
  // on /profile immediately inform both extraction and deterministic verdicts.
  if (authenticatedUserId) {
    try {
      const profileRow = await prisma.userProfile.findUnique({
        where: { userId: authenticatedUserId },
        select: { profileJson: true },
      });
      if (profileRow?.profileJson) {
        const seeded = seedFactsFromUserProfile(
          profileRow.profileJson,
          new Date().toISOString()
        );
        savedProfileFacts = seeded.facts;
        savedProfileProvenance = seeded.provenance;
      }
    } catch {
      // Non-fatal: continue with session facts if profile read fails.
    }
  }

  const initialState = hydrateChatState(initialSession);
  const recentTurns = initialState.messages.slice(-6).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  // 2. Run Qwen/mock extraction OUTSIDE the DB advisory lock so network I/O
  //    never holds a PostgreSQL transaction open.
  let extractedFacts: UserProfileFacts = {};
  let extractedEvidence: Partial<Record<FactKey, string>> = {};
  let extractedConfidence: Partial<Record<FactKey, number>> = {};
  let needsConfirmation: NeedsConfirmationItem[] = [];
  let extractionFailed = false;
  let mode: "qwen" | "mock" =
    process.env.GEMINI_API_KEY?.trim() || process.env.QWEN_API_KEY?.trim()
      ? "qwen"
      : "mock";

  // Extract conversational document intents & ambiguities in parallel with fact NLU
  const initialWorkflow = initialState.workflow ?? createEmptyWorkflowState();
  const docNlu = message
    ? extractDocumentIntents({
        message,
        activeQuestionDocId: initialWorkflow.activeQuestionDocId,
        pendingClarificationDocId: initialWorkflow.pendingClarificationDocId,
      })
    : { updates: [], ambiguousDocIds: [], askingHowToObtainDocId: null };

  if (message) {
    const effectiveLanguage = language ?? initialState.language;
    const effectiveCaregiverMode = caregiverMode ?? initialState.caregiverMode;

    try {
      const extraction = await extractFactsFromMessage({
        userMessage: message,
        caregiverMode: effectiveCaregiverMode,
        knownFacts: initialState.facts,
        savedProfileFacts,
        recentTurns,
        language: effectiveLanguage,
      });
      extractedFacts = extraction.facts;
      extractedEvidence = extraction.evidence;
      extractedConfidence = extraction.confidence;
      needsConfirmation = extraction.needsConfirmation;
      extractionFailed = extraction.extractionFailed;
      mode = extraction.mode;
    } catch (err) {
      if (err instanceof ExtractionProviderError) {
        return fail(err.code, err.message, err.status);
      }
      return fail(
        "EXTRACTION_UNAVAILABLE",
        "Fact extraction service is temporarily unavailable.",
        502
      );
    }
  }

  const activeSchemes = await resolveActiveSchemes();
  const questionBank = getQuestionBank();
  const documentDag = getDocumentDag();

  // 3. Atomically merge facts, evaluate rules, and persist under a session lock
  const result = await withAdvisoryLock("chat_sessions", sessionId, async (tx) => {
    const lockedSession = await tx.session.findUniqueOrThrow({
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
    let state = hydrateChatState(lockedSession);
    if (language !== undefined) {
      state = { ...state, language };
    }
    if (caregiverMode !== undefined) {
      state = { ...state, caregiverMode };
    }

    // Seed any missing saved profile facts (never overwriting newer session
    // edits or removed facts unless absent).
    if (Object.keys(savedProfileFacts).length > 0 && (!removeFacts || removeFacts.length === 0)) {
      const missingProfileFacts: Partial<UserProfileFacts> = {};
      for (const [k, v] of Object.entries(savedProfileFacts)) {
        const key = k as FactKey;
        if (state.facts[key] === undefined && v !== undefined) {
          (missingProfileFacts as Record<string, unknown>)[key] = v;
        }
      }
      if (Object.keys(missingProfileFacts).length > 0) {
        const seededMerge = mergeFacts(state, missingProfileFacts, "user_verified", {
          updatedAt: nowIso,
          note: "from saved profile",
        });
        state = seededMerge.nextState;
      }
    }
    void savedProfileProvenance;

    const appliedFacts: Partial<UserProfileFacts> = {};

    if (message && !extractionFailed && Object.keys(extractedFacts).length > 0) {
      const mergedLlm = mergeFacts(state, extractedFacts, "llm_extracted", {
        evidence: extractedEvidence,
        confidence: extractedConfidence,
        updatedAt: nowIso,
      });
      state = mergedLlm.nextState;
      Object.assign(appliedFacts, mergedLlm.appliedFacts);
    }

    if (directFactPatch && Object.keys(directFactPatch).length > 0) {
      const patchSource = verified ? "user_verified" : "chip_selected";
      const mergedPatch = mergeFacts(state, directFactPatch, patchSource, {
        updatedAt: nowIso,
      });
      state = mergedPatch.nextState;
      Object.assign(appliedFacts, mergedPatch.appliedFacts);
    }

    // Apply explicit fact removals (user clicked X on a fact chip)
    let workingAsked: FactKey[] = [...state.asked];
    if (removeFacts && removeFacts.length > 0) {
      const nextFacts = { ...state.facts };
      const nextProvenance = { ...state.provenance };
      const removedSet = new Set<FactKey>();
      for (const rawKey of removeFacts) {
        if (!VALID_FACT_KEYS.has(rawKey)) continue;
        const factKey = rawKey as FactKey;
        delete nextFacts[factKey];
        delete nextProvenance[factKey];
        removedSet.add(factKey);
      }
      if (removedSet.size > 0) {
        state = {
          ...state,
          facts: nextFacts,
          provenance: nextProvenance,
        };
        workingAsked = workingAsked.filter((k) => !removedSet.has(k));
      }
    }

    // Mark "Not sure" skipped facts as asked only (no fact value recorded)
    const validSkipFact =
      skipFact && VALID_FACT_KEYS.has(skipFact)
        ? (skipFact as FactKey)
        : undefined;
    if (validSkipFact && !workingAsked.includes(validSkipFact)) {
      workingAsked.push(validSkipFact);
    }

    const isPreferenceOnlyUpdate =
      !message &&
      !directFactPatch &&
      (!removeFacts || removeFacts.length === 0) &&
      !validSkipFact &&
      !requestReview &&
      selectSchemeSlug === undefined &&
      workflowPhase === undefined &&
      (!documentUpdates || documentUpdates.length === 0) &&
      !applicationStepUpdate &&
      !applicationReference;

    const isQuietApplicationProgressUpdate =
      !message &&
      !directFactPatch &&
      selectSchemeSlug === undefined &&
      (!documentUpdates || documentUpdates.length === 0) &&
      (Boolean(applicationStepUpdate) || Boolean(applicationReference));

    // 3b. Synchronize persistent conversational workflow state (scheme selection,
    //     spoken & manual document checklist updates, application progress)
    let workflow: CopilotWorkflowState = {
      ...(state.workflow ?? createEmptyWorkflowState(nowIso)),
    };
    const newlyUpdatedDocs: { name: string; availability: string }[] = [];
    let ambiguousDocName: string | null = null;

    if (selectSchemeSlug !== undefined) {
      if (selectSchemeSlug === null) {
        workflow = {
          ...workflow,
          phase: "discovery",
          selectedSchemeSlug: null,
          pendingClarificationDocId: null,
          activeQuestionDocId: null,
          lastUpdatedAt: nowIso,
        };
      } else {
        const matchedScheme = activeSchemes.find(
          (s) => s.slug === selectSchemeSlug
        );
        if (matchedScheme) {
          workflow = {
            ...workflow,
            phase: workflowPhase ?? "document_collection",
            selectedSchemeSlug: matchedScheme.slug,
            pendingClarificationDocId: null,
            lastUpdatedAt: nowIso,
          };
        }
      }
    } else if (workflowPhase !== undefined) {
      workflow = {
        ...workflow,
        phase: workflowPhase,
        lastUpdatedAt: nowIso,
      };
    }

    // Apply spoken/typed document updates from natural language
    if (docNlu.updates.length > 0) {
      const validVoiceUpdates = docNlu.updates.filter((u) =>
        Boolean(documentDag[u.docId])
      );
      if (validVoiceUpdates.length > 0) {
        const appliedVoice = applyDocumentAvailabilityUpdates(
          workflow,
          validVoiceUpdates.map((u) => ({
            docId: u.docId,
            availability: u.availability,
          })),
          "user_voice",
          nowIso
        );
        workflow = appliedVoice.workflow;
        if (Object.keys(appliedVoice.factPatch).length > 0) {
          const mergedDocFacts = mergeFacts(
            state,
            appliedVoice.factPatch,
            "llm_extracted",
            { updatedAt: nowIso, note: "from conversational document response" }
          );
          state = mergedDocFacts.nextState;
          Object.assign(appliedFacts, mergedDocFacts.appliedFacts);
        }
        for (const u of validVoiceUpdates) {
          newlyUpdatedDocs.push({
            name: documentDag[u.docId]?.name ?? u.docId,
            availability: u.availability,
          });
        }
      }
    }

    // Apply explicit manual checklist updates (two-way sync with AI context!)
    if (documentUpdates && documentUpdates.length > 0) {
      const validManualUpdates = documentUpdates.filter((u) =>
        Boolean(documentDag[u.docId])
      );
      if (validManualUpdates.length > 0) {
        const appliedManual = applyDocumentAvailabilityUpdates(
          workflow,
          validManualUpdates,
          "user_manual",
          nowIso
        );
        workflow = appliedManual.workflow;
        if (Object.keys(appliedManual.factPatch).length > 0) {
          const mergedManualFacts = mergeFacts(
            state,
            appliedManual.factPatch,
            "user_verified",
            { updatedAt: nowIso, note: "from checklist update" }
          );
          state = mergedManualFacts.nextState;
          Object.assign(appliedFacts, mergedManualFacts.appliedFacts);
        }
        for (const u of validManualUpdates) {
          newlyUpdatedDocs.push({
            name: documentDag[u.docId]?.name ?? u.docId,
            availability: u.availability,
          });
        }
      }
    }

    // Track ambiguous answers so the AI clarifies instead of assuming
    if (docNlu.ambiguousDocIds.length > 0) {
      const firstAmbiguous = docNlu.ambiguousDocIds.find((id) =>
        Boolean(documentDag[id])
      );
      if (firstAmbiguous) {
        workflow = {
          ...workflow,
          pendingClarificationDocId: firstAmbiguous,
          lastUpdatedAt: nowIso,
        };
        ambiguousDocName = documentDag[firstAmbiguous]?.name ?? firstAmbiguous;
      }
    }

    if (applicationStepUpdate) {
      workflow = updateApplicationProgress(
        workflow,
        {
          schemeSlug: applicationStepUpdate.schemeSlug,
          stepIndex: applicationStepUpdate.stepIndex,
          completed: applicationStepUpdate.completed,
        },
        nowIso
      );
    }

    if (applicationReference) {
      workflow = updateApplicationProgress(
        workflow,
        {
          schemeSlug: applicationReference.schemeSlug,
          referenceNumber: applicationReference.referenceNumber,
          submissionConfirmed: applicationReference.confirmed,
        },
        nowIso
      );
    }

    // 4. Deterministic rule evaluation (Qwen never touches verdict or schemes)
    const schemesEval = evaluateSchemes(state.facts, activeSchemes);
    const pivots = findPivots(schemesEval, activeSchemes);

    // Build selected scheme checklist & guide if a scheme is selected
    const selectedSchemeDoc = workflow.selectedSchemeSlug
      ? activeSchemes.find((s) => s.slug === workflow.selectedSchemeSlug) ?? null
      : null;

    let checklist: SchemeChecklistSummary | null = null;
    let selectedSchemeGuide: SchemeGuide | null = null;

    if (selectedSchemeDoc) {
      checklist = buildSchemeChecklist(
        selectedSchemeDoc,
        workflow,
        state.facts,
        documentDag,
        new Date(nowIso)
      );
      selectedSchemeGuide = getSchemeGuide(selectedSchemeDoc);

      // Update activeQuestionDocId to the next single unconfirmed document so
      // follow-up "Yes"/"No"/"I think I have it" resolves deterministically.
      if (
        !workflow.pendingClarificationDocId &&
        checklist.nextUnconfirmedDocId
      ) {
        workflow = {
          ...workflow,
          activeQuestionDocId: checklist.nextUnconfirmedDocId,
          lastUpdatedAt: nowIso,
        };
      } else if (!checklist.nextUnconfirmedDocId) {
        workflow = {
          ...workflow,
          activeQuestionDocId: null,
          phase: checklist.allRequiredAvailable
            ? "application_guidance"
            : workflow.phase,
          lastUpdatedAt: nowIso,
        };
      }

      // Refresh checklist once with updated activeQuestionDocId highlight
      checklist = buildSchemeChecklist(
        selectedSchemeDoc,
        workflow,
        state.facts,
        documentDag,
        new Date(nowIso)
      );
    }

    // On preference-only updates (language / caregiver toggle), keep the
    // currently active question's fact eligible so it re-phrases instead of
    // skipping ahead to a different question.
    const prevSnapshot = lockedSession.evaluationSnapshotJson as {
      nextQuestion?: { fact?: string } | null;
    } | null;
    const prevActiveFact =
      prevSnapshot?.nextQuestion?.fact &&
      VALID_FACT_KEYS.has(prevSnapshot.nextQuestion.fact)
        ? (prevSnapshot.nextQuestion.fact as FactKey)
        : undefined;

    const askedForSelection =
      isPreferenceOnlyUpdate && prevActiveFact
        ? workingAsked.filter((k) => k !== prevActiveFact)
        : workingAsked;

    // 5. Select at most 1 highest-info-gain follow-up question (during discovery)
    const [selectedQuestion] =
      workflow.phase === "discovery"
        ? selectNextQuestions(schemesEval, activeSchemes, questionBank, {
            max: 1,
            asked: askedForSelection,
          })
        : [];

    const nextAsked: FactKey[] = selectedQuestion
      ? workingAsked.includes(selectedQuestion.fact)
        ? [...workingAsked]
        : [...workingAsked, selectedQuestion.fact]
      : [...workingAsked];

    const readyForReview = computeReadyForReview(
      schemesEval,
      nextAsked,
      Boolean(requestReview)
    );

    const formattedNext =
      selectedQuestion && !readyForReview && workflow.phase === "discovery"
        ? formatQuestionForDisplay(selectedQuestion, activeSchemes, {
            language: state.language,
            caregiverMode: state.caregiverMode,
          })
        : undefined;

    const nextQuestionPayload = formattedNext
      ? {
          fact: formattedNext.fact,
          prompt: formattedNext.prompt,
          chips: formattedNext.chips,
          why: formattedNext.whyText,
        }
      : null;

    const hasEligibleSchemes = schemesEval.some((s) => s.verdict === "ELIGIBLE");
    const shouldShowSchemeCards =
      workflow.phase === "discovery" &&
      (hasEligibleSchemes ||
        (Boolean(message) &&
          /\b(scheme|eligible|qualify|yojana|योजना|पात्र)\b/i.test(message ?? "")));

    const uiActions: CopilotUiAction[] = computeUiActions({
      workflow,
      schemes: schemesEval,
      checklist,
      showSchemeCards: shouldShowSchemeCards,
    });

    const deterministicReply = buildDeterministicGroundedReply({
      userMessage: message ?? chipLabel ?? "",
      language: state.language,
      caregiverMode: state.caregiverMode,
      profileName,
      facts: state.facts,
      schemes: schemesEval,
      catalog: activeSchemes,
      pivots,
      nextQuestion: formattedNext
        ? { prompt: formattedNext.prompt, why: formattedNext.whyText }
        : undefined,
      detailLevel: detailLevel ?? "quick",
      workflow,
      checklist,
      selectedSchemeGuide,
      ambiguousDocName,
      askingHowToObtainDocId: docNlu.askingHowToObtainDocId,
      newlyUpdatedDocs,
    });

    const shouldAppendAssistantMessage =
      !isPreferenceOnlyUpdate &&
      !isQuietApplicationProgressUpdate &&
      (Boolean(message) ||
        Boolean(directFactPatch && chipLabel) ||
        Boolean(validSkipFact) ||
        Boolean(requestReview) ||
        (selectSchemeSlug !== undefined && selectSchemeSlug !== null) ||
        (documentUpdates !== undefined && documentUpdates.length > 0));

    const updatedMessages: ChatMessage[] = [...state.messages];
    if (!isPreferenceOnlyUpdate && !isQuietApplicationProgressUpdate) {
      if (message) {
        updatedMessages.push({
          role: "user",
          content: message,
          timestamp: nowIso,
        });
      } else if (directFactPatch && chipLabel) {
        updatedMessages.push({
          role: "user",
          content: chipLabel,
          timestamp: nowIso,
          factPatch: directFactPatch,
        });
      } else if (selectSchemeSlug && selectedSchemeDoc) {
        updatedMessages.push({
          role: "user",
          content: `Prepare documents for ${selectedSchemeDoc.name}`,
          timestamp: nowIso,
        });
      }

      if (shouldAppendAssistantMessage) {
        updatedMessages.push({
          role: "assistant",
          content: deterministicReply || buildReviewReadyMessage(state.language),
          timestamp: nowIso,
          ...(uiActions.length > 0 ? { uiActions } : {}),
        });
      }
    }

    const cappedMessages = trimMessages(updatedMessages);

    const snapshot = {
      asked: nextAsked,
      schemes: schemesEval,
      pivots,
      nextQuestion: nextQuestionPayload,
      readyForReview,
      workflow,
      uiActions,
      mode,
      updatedAt: nowIso,
    };

    await tx.session.update({
      where: { id: sessionId },
      data: {
        language: state.language,
        caregiverMode: state.caregiverMode,
        factsJson: state.facts as Prisma.InputJsonValue,
        provenanceJson: state.provenance as unknown as Prisma.InputJsonValue,
        messagesJson: cappedMessages as unknown as Prisma.InputJsonValue,
        evaluationSnapshotJson: snapshot as unknown as Prisma.InputJsonValue,
      },
    });

    // Write back confirmed directFactPatch (chip taps / inline edits) into
    // UserProfile so future sessions & Dashboard remember them automatically.
    // Raw unconfirmed LLM extractions NEVER auto-overwrite the saved profile.
    if (
      authenticatedUserId &&
      directFactPatch &&
      Object.keys(directFactPatch).length > 0 &&
      !state.caregiverMode
    ) {
      const profilePatch = factsToProfilePatch(directFactPatch);
      if (Object.keys(profilePatch).length > 0) {
        const existingProfileRow = await tx.userProfile.findUnique({
          where: { userId: authenticatedUserId },
          select: { profileJson: true, preferencesJson: true, version: true },
        });
        if (existingProfileRow) {
          const existingProfile =
            existingProfileRow.profileJson &&
            typeof existingProfileRow.profileJson === "object" &&
            !Array.isArray(existingProfileRow.profileJson)
              ? (existingProfileRow.profileJson as Record<string, unknown>)
              : {};
          const existingPrefs =
            existingProfileRow.preferencesJson &&
            typeof existingProfileRow.preferencesJson === "object" &&
            !Array.isArray(existingProfileRow.preferencesJson)
              ? (existingProfileRow.preferencesJson as Partial<StoredPreferences>)
              : {};
          const mergedProfile = mergeProfilePatch(
            existingProfile,
            existingPrefs,
            profilePatch
          );
          await tx.userProfile.update({
            where: { userId: authenticatedUserId },
            data: {
              profileJson: mergedProfile.profile as Prisma.InputJsonValue,
              preferencesJson:
                mergedProfile.preferences as unknown as Prisma.InputJsonValue,
              version: { increment: 1 },
            },
          });
        }
      }
    }

    return {
      sessionId,
      language: state.language,
      caregiverMode: state.caregiverMode,
      extractedFacts,
      appliedFacts,
      mergedFacts: state.facts,
      provenance: state.provenance,
      asked: nextAsked,
      schemes: schemesEval,
      pivots,
      ...(nextQuestionPayload ? { nextQuestion: nextQuestionPayload } : {}),
      needsConfirmation,
      extractionFailed,
      readyForReview,
      workflow,
      uiActions,
      ...(checklist ? { checklist } : {}),
      ...(selectedSchemeGuide ? { selectedSchemeGuide } : {}),
      mode,
      _assistantReply:
        isPreferenceOnlyUpdate || isQuietApplicationProgressUpdate
          ? undefined
          : deterministicReply || buildReviewReadyMessage(state.language),
      _cappedMessages: cappedMessages,
      _ambiguousDocName: ambiguousDocName,
      _newlyUpdatedDocs: newlyUpdatedDocs,
    };
  });

  // 6. On free-text message turns, generate a concise grounded reply OUTSIDE
  //    the DB lock using 100% of verified facts + deterministic verdicts + workflow.
  const {
    _assistantReply: fallbackAssistantReply,
    _cappedMessages: storedMessages,
    _ambiguousDocName: ambiguousDocNameForLlm,
    _newlyUpdatedDocs: newlyUpdatedDocsForLlm,
    ...publicResult
  } = result;

  if (message) {
    const grounded = await generateGroundedReply({
      userMessage: message,
      language: publicResult.language,
      caregiverMode: publicResult.caregiverMode,
      profileName,
      facts: publicResult.mergedFacts,
      schemes: publicResult.schemes,
      catalog: activeSchemes,
      pivots: publicResult.pivots,
      nextQuestion: publicResult.nextQuestion
        ? {
            prompt: publicResult.nextQuestion.prompt,
            why: publicResult.nextQuestion.why,
          }
        : undefined,
      recentTurns,
      detailLevel: detailLevel ?? "quick",
      workflow: publicResult.workflow,
      checklist: publicResult.checklist ?? null,
      selectedSchemeGuide: publicResult.selectedSchemeGuide ?? null,
      ambiguousDocName: ambiguousDocNameForLlm,
      askingHowToObtainDocId: docNlu.askingHowToObtainDocId,
      newlyUpdatedDocs: newlyUpdatedDocsForLlm,
    });

    // Update the last assistant message in Postgres if Qwen produced a richer reply
    if (
      grounded.reply &&
      grounded.reply !== fallbackAssistantReply &&
      storedMessages.length > 0 &&
      storedMessages[storedMessages.length - 1]?.role === "assistant"
    ) {
      const updatedLog = [...storedMessages];
      updatedLog[updatedLog.length - 1] = {
        ...updatedLog[updatedLog.length - 1]!,
        content: grounded.reply,
      };
      await prisma.session.update({
        where: { id: sessionId },
        data: { messagesJson: updatedLog as unknown as Prisma.InputJsonValue },
      });
    }

    return ok({
      ...publicResult,
      assistantReply: grounded.reply,
      replyMode: grounded.mode,
    });
  }

  return ok({
    ...publicResult,
    ...(fallbackAssistantReply ? { assistantReply: fallbackAssistantReply } : {}),
    replyMode: "deterministic",
  });
}
