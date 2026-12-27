import { getSessionUser } from "@/lib/auth/session";
import { fail, ok } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function deriveSessionTitle(
  messagesJson: unknown,
  factsJson: unknown,
  caregiverMode: boolean
): string {
  if (Array.isArray(messagesJson)) {
    const firstUser = messagesJson.find(
      (m): m is { role: string; content: string } =>
        Boolean(
          m &&
            typeof m === "object" &&
            (m as { role?: unknown }).role === "user" &&
            typeof (m as { content?: unknown }).content === "string" &&
            !(m as { content: string }).content.startsWith("[Updated facts:")
        )
    );
    if (firstUser) {
      const clean = firstUser.content.replace(/\s+/g, " ").trim();
      if (clean.length > 0) {
        return clean.length > 64 ? `${clean.slice(0, 63)}…` : clean;
      }
    }
  }

  if (factsJson && typeof factsJson === "object" && !Array.isArray(factsJson)) {
    const keys = Object.keys(factsJson);
    if (keys.length > 0) {
      return caregiverMode ? "Family eligibility check" : "Eligibility check";
    }
  }

  return caregiverMode ? "New family check" : "New eligibility check";
}

function summarizeSnapshot(snapshotJson: unknown): {
  eligibleCount: number;
  needsInfoCount: number;
} {
  if (
    !snapshotJson ||
    typeof snapshotJson !== "object" ||
    Array.isArray(snapshotJson)
  ) {
    return { eligibleCount: 0, needsInfoCount: 0 };
  }
  const schemes = (snapshotJson as { schemes?: unknown }).schemes;
  if (!Array.isArray(schemes)) {
    return { eligibleCount: 0, needsInfoCount: 0 };
  }
  let eligibleCount = 0;
  let needsInfoCount = 0;
  for (const s of schemes) {
    if (!s || typeof s !== "object") continue;
    const verdict = (s as { verdict?: unknown }).verdict;
    if (verdict === "ELIGIBLE") eligibleCount += 1;
    else if (verdict === "INSUFFICIENT_INFO") needsInfoCount += 1;
  }
  return { eligibleCount, needsInfoCount };
}

/**
 * GET /api/chat/history
 * Lists the signed-in user's recent Co-Pilot sessions for the history rail.
 * Anonymous visitors receive `{ authenticated: false, sessions: [] }` so the
 * UI can render a calm sign-in prompt without throwing a 401 console error.
 */
export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return ok({ authenticated: false, sessions: [] });
  }

  const rows = await prisma.session.findMany({
    where: { userId: user.id },
    orderBy: { updatedAt: "desc" },
    take: 40,
    select: {
      id: true,
      language: true,
      caregiverMode: true,
      status: true,
      factsJson: true,
      messagesJson: true,
      evaluationSnapshotJson: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  const sessions = rows
    .filter((row) => {
      const msgCount = Array.isArray(row.messagesJson)
        ? row.messagesJson.length
        : 0;
      return msgCount > 0 || row.status === "approved";
    })
    .map((row) => {
    const factsCount =
      row.factsJson &&
      typeof row.factsJson === "object" &&
      !Array.isArray(row.factsJson)
        ? Object.keys(row.factsJson).length
        : 0;
    const messageCount = Array.isArray(row.messagesJson)
      ? row.messagesJson.length
      : 0;
    const { eligibleCount, needsInfoCount } = summarizeSnapshot(
      row.evaluationSnapshotJson
    );

    return {
      id: row.id,
      title: deriveSessionTitle(
        row.messagesJson,
        row.factsJson,
        row.caregiverMode
      ),
      language:
        row.language === "hi" || row.language === "mr" ? row.language : "en",
      caregiverMode: row.caregiverMode,
      status: row.status,
      factsCount,
      messageCount,
      eligibleCount,
      needsInfoCount,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });

  return ok({ authenticated: true, sessions });
}

/**
 * DELETE /api/chat/history?id=<uuid>
 * Deletes a single Co-Pilot session owned by the signed-in user.
 */
export async function DELETE(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return fail("UNAUTHORIZED", "Authentication required.", 401);
  }

  const { searchParams } = new URL(req.url);
  const sessionId = searchParams.get("id")?.trim();
  if (!sessionId || !UUID_RE.test(sessionId)) {
    return fail(
      "INVALID_SESSION_ID",
      "Query parameter `id` must be a valid UUID.",
      400
    );
  }

  // Atomic single-query delete scoped to the signed-in owner (eliminates P2025 races).
  const deleted = await prisma.session.deleteMany({
    where: { id: sessionId, userId: user.id },
  });

  if (deleted.count === 0) {
    // Distinguish cross-user forbidden attempts from already-deleted rows (idempotent).
    const other = await prisma.session.findUnique({
      where: { id: sessionId },
      select: { id: true, userId: true },
    });
    if (other && other.userId !== user.id) {
      return fail("FORBIDDEN", "You do not have access to this session.", 403);
    }
    return ok({ deletedId: sessionId, alreadyDeleted: true });
  }

  return ok({ deletedId: sessionId });
}
