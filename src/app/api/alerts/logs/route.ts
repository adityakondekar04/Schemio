import { timingSafeEqualString } from "@/lib/auth/crypto";
import { getSessionUser } from "@/lib/auth/session";
import { fail, ok } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { getSmsProviderMode } from "@/lib/sms/provider";
import { maskPhoneE164 } from "@/lib/whatsapp/phone";
import { getWhatsAppProviderMode } from "@/lib/whatsapp/provider";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isAdminAuthorized(req: Request): boolean {
  const configured = process.env.ADMIN_TRIGGER_SECRET?.trim();
  const provided = req.headers.get("x-admin-secret")?.trim();
  if (!configured || !provided) return false;
  return timingSafeEqualString(provided, configured);
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const rawLimit = Number(url.searchParams.get("limit") ?? "20");
  const take = Number.isFinite(rawLimit)
    ? Math.min(50, Math.max(1, Math.floor(rawLimit)))
    : 20;

  const admin = isAdminAuthorized(req);
  let ownerUserId: string | null = null;

  if (!admin) {
    const user = await getSessionUser();
    if (!user) {
      return fail(
        "UNAUTHORIZED",
        "Sign in or provide a valid admin secret to view alert logs.",
        401
      );
    }
    ownerUserId = user.id;
  }

  const rows = await prisma.whatsappNotification.findMany({
    where: ownerUserId
      ? {
          subscription: {
            verifiedPlan: {
              userId: ownerUserId,
            },
          },
        }
      : undefined,
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      schemeVersion: true,
      channel: true,
      status: true,
      provider: true,
      providerMessageId: true,
      checklistToken: true,
      errorMessage: true,
      createdAt: true,
      sentAt: true,
      subscription: {
        select: {
          phoneE164: true,
          preferredLanguage: true,
          isActive: true,
        },
      },
      scheme: {
        select: {
          slug: true,
          name: true,
        },
      },
    },
  });

  const notifications = rows.map((row) => ({
    id: row.id,
    schemeSlug: row.scheme.slug,
    schemeName: row.scheme.name,
    schemeVersion: row.schemeVersion,
    maskedPhone: maskPhoneE164(row.subscription.phoneE164),
    language: row.subscription.preferredLanguage,
    subscriptionActive: row.subscription.isActive,
    channel: row.channel ?? "whatsapp",
    status: row.status,
    provider: row.provider,
    providerMessageId: row.providerMessageId,
    checklistToken: row.checklistToken,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt.toISOString(),
    sentAt: row.sentAt?.toISOString() ?? null,
  }));

  return ok(
    {
      provider: getWhatsAppProviderMode(),
      smsProvider: getSmsProviderMode(),
      notifications,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
