import { Prisma } from "@prisma/client";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import {
  getSessionStarter,
  hydrateChatState,
  seedFactsFromUserProfile,
} from "@/lib/chat/state";
import { fail, ok, parseBody } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

  const created = await prisma.session.create({
    data: {
      userId: user?.id ?? null,
      language,
      caregiverMode,
      factsJson: seededFacts as Prisma.InputJsonValue,
      provenanceJson: seededProvenance as Prisma.InputJsonValue,
      messagesJson: [] as Prisma.InputJsonValue,
      evaluationSnapshotJson: {
        asked: [],
        schemes: [],
        pivots: [],
        readyForReview: false,
        updatedAt: nowIso,
      } as Prisma.InputJsonValue,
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

  return ok({
    sessionId: session.id,
    status: session.status,
    language: state.language,
    caregiverMode: state.caregiverMode,
    facts: state.facts,
    provenance: state.provenance,
    messages: state.messages,
    asked: state.asked,
    evaluationSnapshot: session.evaluationSnapshotJson,
    initialPrompt: starter.initialPrompt,
    quickChips: starter.quickChips,
    updatedAt: session.updatedAt.toISOString(),
  });
}
