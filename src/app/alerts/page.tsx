import type { Metadata } from "next";
import { AlertsClient } from "@/components/alerts/AlertsClient";
import { getSessionUser } from "@/lib/auth/session";
import {
  getVerifiedPlanByToken,
  isValidChecklistToken,
} from "@/lib/plan/service";
import { prisma } from "@/lib/prisma";
import { getSmsProviderMode } from "@/lib/sms/provider";
import { getWhatsAppProviderMode } from "@/lib/whatsapp/provider";
import type { AlertLanguage } from "@/lib/whatsapp/templates";
import { buildSandboxJoinUrl } from "@/lib/whatsapp/twilio";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "SMS & Scheme Alerts — Schemio",
  description:
    "Opt in to deterministic SMS and WhatsApp alerts for newly published government schemes you verifiably qualify for.",
};

export default async function AlertsPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string }>;
}) {
  const { plan } = await searchParams;
  const rawToken = typeof plan === "string" ? plan.trim() : "";

  let validPlanToken: string | null = null;
  let planLanguage: AlertLanguage = "en";

  if (isValidChecklistToken(rawToken)) {
    const payload = await getVerifiedPlanByToken(rawToken).catch(() => null);
    if (payload) {
      validPlanToken = rawToken;
      planLanguage = payload.language;
    }
  }

  let initialPhone = "";
  const sessionUser = await getSessionUser().catch(() => null);
  if (sessionUser) {
    const row = await prisma.user
      .findUnique({
        where: { id: sessionUser.id },
        select: { phoneE164: true },
      })
      .catch(() => null);
    if (row?.phoneE164) {
      initialPhone = row.phoneE164;
    }
  }

  return (
    <AlertsClient
      planToken={validPlanToken}
      planLanguage={planLanguage}
      initialPhone={initialPhone}
      smsProviderMode={getSmsProviderMode()}
      providerMode={getWhatsAppProviderMode()}
      sandboxJoinUrl={buildSandboxJoinUrl()}
      sandboxJoinCode={process.env.TWILIO_SANDBOX_JOIN_CODE?.trim() || null}
      showDemoTrigger={process.env.NEXT_PUBLIC_SHOW_DEMO_TRIGGER === "1"}
    />
  );
}
