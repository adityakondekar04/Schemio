import { z } from "zod";
import { timingSafeEqualString } from "@/lib/auth/crypto";
import { fail, ok, parseBody } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { rowToSchemeDoc } from "@/lib/schemes/repository";
import { matchAndNotify } from "@/lib/whatsapp/matcher";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TriggerSchema = z.object({
  schemeSlug: z
    .string()
    .min(1, "schemeSlug is required.")
    .max(120)
    .regex(/^[a-z0-9-]+$/, "Invalid scheme slug."),
  dryRun: z.boolean().optional(),
});

function verifyAdminSecret(req: Request): boolean {
  const configured = process.env.ADMIN_TRIGGER_SECRET?.trim();
  const provided = req.headers.get("x-admin-secret")?.trim();
  if (!configured || !provided) return false;
  return timingSafeEqualString(provided, configured);
}

export async function POST(req: Request) {
  if (!verifyAdminSecret(req)) {
    return fail("UNAUTHORIZED", "Valid admin secret header required.", 401);
  }

  const parsed = await parseBody(req, TriggerSchema);
  if (!parsed.ok) return parsed.response;

  const { schemeSlug, dryRun = false } = parsed.data;

  const schemeRow = await prisma.scheme.findFirst({
    where: { slug: schemeSlug },
    orderBy: { version: "desc" },
  });

  if (!schemeRow) {
    return fail("SCHEME_NOT_FOUND", `Scheme "${schemeSlug}" not found.`, 404);
  }

  const doc = rowToSchemeDoc(schemeRow);

  let schemePublished = false;
  if (!schemeRow.isActive && !dryRun) {
    await prisma.scheme.update({
      where: { id: schemeRow.id },
      data: {
        isActive: true,
        publishedAt: new Date(),
      },
    });
    schemePublished = true;
  }

  const result = await matchAndNotify(
    {
      id: schemeRow.id,
      slug: schemeRow.slug,
      version: schemeRow.version,
      doc,
    },
    { dryRun }
  );

  return ok({
    schemePublished,
    ...result,
  });
}
