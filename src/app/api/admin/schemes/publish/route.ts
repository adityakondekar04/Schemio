import { z } from "zod";
import { timingSafeEqualString } from "@/lib/auth/crypto";
import { fail, ok, parseBody } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PublishSchema = z.object({
  schemeSlug: z
    .string()
    .min(1, "schemeSlug is required.")
    .max(120)
    .regex(/^[a-z0-9-]+$/, "Invalid scheme slug."),
});

function verifyAdminSecret(req: Request): boolean {
  const configured = process.env.ADMIN_TRIGGER_SECRET?.trim();
  const provided = req.headers.get("x-admin-secret")?.trim();
  if (!configured || !provided) return false;
  return timingSafeEqualString(provided, configured);
}

/**
 * Publishes an unpublished scheme row without running the WhatsApp matcher.
 */
export async function POST(req: Request) {
  if (!verifyAdminSecret(req)) {
    return fail("UNAUTHORIZED", "Valid admin secret header required.", 401);
  }

  const parsed = await parseBody(req, PublishSchema);
  if (!parsed.ok) return parsed.response;

  const existing = await prisma.scheme.findFirst({
    where: { slug: parsed.data.schemeSlug },
    orderBy: { version: "desc" },
    select: { id: true, slug: true, version: true, isActive: true },
  });

  if (!existing) {
    return fail(
      "SCHEME_NOT_FOUND",
      `Scheme "${parsed.data.schemeSlug}" not found.`,
      404
    );
  }

  const updated = await prisma.scheme.update({
    where: { id: existing.id },
    data: {
      isActive: true,
      publishedAt: new Date(),
    },
    select: { id: true, slug: true, version: true, isActive: true, publishedAt: true },
  });

  return ok({
    schemePublished: !existing.isActive,
    scheme: {
      ...updated,
      publishedAt: updated.publishedAt.toISOString(),
    },
  });
}
