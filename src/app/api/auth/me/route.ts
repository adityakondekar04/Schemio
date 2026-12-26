import { getSessionUser } from "@/lib/auth/session";
import { fail, ok } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return fail("UNAUTHORIZED", "Authentication required.", 401);
  }
  return ok({ user });
}
