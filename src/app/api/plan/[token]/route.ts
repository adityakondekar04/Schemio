import { fail, ok } from "@/lib/http";
import { getVerifiedPlanByToken } from "@/lib/plan/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE_HEADERS: HeadersInit = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex",
};

function notFoundResponse() {
  return fail("PLAN_NOT_FOUND", "Action plan not found.", 404, {
    headers: PRIVATE_HEADERS,
  });
}

/**
 * GET /api/plan/[token]
 * Fetches a verified action plan by its 128-bit capability token.
 * Returns the exact same 404 response for malformed and unknown tokens to prevent probing.
 */
export async function GET(
  _req: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const payload = await getVerifiedPlanByToken(token);

  if (!payload) {
    return notFoundResponse();
  }

  return ok(
    {
      approvedFacts: payload.approvedFacts,
      schemes: payload.schemes,
      verdictsTrace: payload.verdictsTrace,
      actionPlans: payload.actionPlans,
      auditLog: payload.auditLog,
      language: payload.language,
      caregiverMode: payload.caregiverMode,
    },
    { headers: PRIVATE_HEADERS }
  );
}
