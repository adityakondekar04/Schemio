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
    verified: z.boolean().optional(),
    requestReview: z.boolean().optional(),
  })
  .refine(
    (data) =>
      Boolean(data.message) ||
      (data.directFactPatch !== undefined &&
        Object.keys(data.directFactPatch).length > 0) ||
      data.requestReview === true,
    {
      message:
        "Provide at least one of `message`, non-empty `directFactPatch`, or `requestReview`.",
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

  const { sessionId, message, directFactPatch, verified, requestReview } =
    parsed.data;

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
    try {
      const extraction = await extractFactsFromMessage({
        userMessage: message,
        caregiverMode: initialState.caregiverMode,
        knownFacts: initialState.facts,
        language: initialState.language,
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

    if (message && !extractionFailed && Object.keys(extractedFacts).length > 0) {
      const mergedLlm = mergeFacts(state, extractedFacts, "llm_extracted", {
        evidence: extractedEvidence,
        confidence: extractedConfidence,
        updatedAt: nowIso,
      });
      state = mergedLlm.nextState;
    }

    if (directFactPatch && Object.keys(directFactPatch).length > 0) {
      const patchSource = verified ? "user_verified" : "chip_selected";
      const mergedPatch = mergeFacts(state, directFactPatch, patchSource, {
        updatedAt: nowIso,
      });
      state = mergedPatch.nextState;
    }

    // 4. Deterministic rule evaluation (Qwen never touches verdict or schemes)
    const schemesEval = evaluateSchemes(state.facts, activeSchemes);
    const pivots = findPivots(schemesEval, activeSchemes);

    // 5. Select at most 1 highest-info-gain follow-up question
    const [selectedQuestion] = selectNextQuestions(
      schemesEval,
      activeSchemes,
      questionBank,
      {
        max: 1,
        asked: state.asked,
      }
    );

    const nextAsked: FactKey[] = selectedQuestion
      ? state.asked.includes(selectedQuestion.fact)
        ? [...state.asked]
        : [...state.asked, selectedQuestion.fact]
      : [...state.asked];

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

    const updatedMessages: ChatMessage[] = [...state.messages];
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

    const cappedMessages = trimMessages(updatedMessages);

    const snapshot = {
      asked: nextAsked,
      schemes: schemesEval,
      pivots,
      readyForReview,
      mode,
      updatedAt: nowIso,
    };

    await tx.session.update({
      where: { id: sessionId },
      data: {
        factsJson: state.facts as Prisma.InputJsonValue,
        provenanceJson: state.provenance as unknown as Prisma.InputJsonValue,
        messagesJson: cappedMessages as unknown as Prisma.InputJsonValue,
        evaluationSnapshotJson: snapshot as unknown as Prisma.InputJsonValue,
      },
    });

    return {
      sessionId,
      extractedFacts,
      mergedFacts: state.facts,
      schemes: schemesEval,
      pivots,
      ...(formattedNext
        ? {
            nextQuestion: {
              fact: formattedNext.fact,
              prompt: formattedNext.prompt,
              chips: formattedNext.chips,
              why: formattedNext.whyText,
            },
          }
        : {}),
      needsConfirmation,
      extractionFailed,
      readyForReview,
      mode,
    };
  });

  return ok(result);
}
