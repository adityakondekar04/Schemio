import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import rawQuestions from "@/data/questions.json";
import {
  extractFactsFromMessage,
  ExtractionProviderError,
  type NeedsConfirmationItem,
} from "@/lib/ai/qwen";
import { getSessionUser } from "@/lib/auth/session";
import { computeReadyForReview, mergeFacts } from "@/lib/chat/merge";
import {
  hydrateChatState,
  trimMessages,
  type ChatMessage,
} from "@/lib/chat/state";
import { withAdvisoryLock } from "@/lib/db/locks";
import {
  evaluateSchemes,
  findPivots,
  formatQuestionForDisplay,
  selectNextQuestions,
} from "@/lib/engine";
import { fail, getClientIp, ok, parseBody } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { limit } from "@/lib/rate-limit";
import { getActiveSchemes, getDocumentDag } from "@/lib/schemes/repository";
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
    removeFacts: z.array(z.string().trim().min(1)).max(30).optional(),
    skipFact: z.string().trim().min(1).optional(),
    language: z.enum(["en", "hi", "mr"]).optional(),
    caregiverMode: z.boolean().optional(),
    verified: z.boolean().optional(),
    requestReview: z.boolean().optional(),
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
      data.requestReview === true,
    {
      message:
        "Provide at least one of `message`, non-empty `directFactPatch`, `removeFacts`, `skipFact`, `language`, `caregiverMode`, or `requestReview`.",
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
    removeFacts,
    skipFact,
    language,
    caregiverMode,
    verified,
    requestReview,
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
  }

  const initialState = hydrateChatState(initialSession);

  // 2. Run Qwen/mock extraction OUTSIDE the DB advisory lock so network I/O
  //    never holds a PostgreSQL transaction open.
  let extractedFacts: UserProfileFacts = {};
  let extractedEvidence: Partial<Record<FactKey, string>> = {};
  let extractedConfidence: Partial<Record<FactKey, number>> = {};
  let needsConfirmation: NeedsConfirmationItem[] = [];
  let extractionFailed = false;
  let mode: "qwen" | "mock" = process.env.QWEN_API_KEY?.trim() ? "qwen" : "mock";

  if (message) {
    const effectiveLanguage = language ?? initialState.language;
    const effectiveCaregiverMode = caregiverMode ?? initialState.caregiverMode;

    try {
      const extraction = await extractFactsFromMessage({
        userMessage: message,
        caregiverMode: effectiveCaregiverMode,
        knownFacts: initialState.facts,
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
      !requestReview;

    // 4. Deterministic rule evaluation (Qwen never touches verdict or schemes)
    const schemesEval = evaluateSchemes(state.facts, activeSchemes);
    const pivots = findPivots(schemesEval, activeSchemes);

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

    // 5. Select at most 1 highest-info-gain follow-up question
    const [selectedQuestion] = selectNextQuestions(
      schemesEval,
      activeSchemes,
      questionBank,
      {
        max: 1,
        asked: askedForSelection,
      }
    );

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
      selectedQuestion && !readyForReview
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

    const updatedMessages: ChatMessage[] = [...state.messages];
    if (!isPreferenceOnlyUpdate) {
      if (message) {
        updatedMessages.push({
          role: "user",
          content: message,
          timestamp: nowIso,
        });
      } else if (directFactPatch) {
        updatedMessages.push({
          role: "user",
          content: `[Updated facts: ${Object.keys(directFactPatch).join(", ")}]`,
          timestamp: nowIso,
          factPatch: directFactPatch,
        });
      }

      const assistantReply = formattedNext
        ? formattedNext.prompt
        : buildReviewReadyMessage(state.language);

      updatedMessages.push({
        role: "assistant",
        content: assistantReply,
        timestamp: nowIso,
      });
    }

    const cappedMessages = trimMessages(updatedMessages);

    const snapshot = {
      asked: nextAsked,
      schemes: schemesEval,
      pivots,
      nextQuestion: nextQuestionPayload,
      readyForReview,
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
      mode,
    };
  });

  return ok(result);
}
