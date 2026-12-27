import type { Metadata } from "next";
import { AlertsClient } from "@/components/alerts/AlertsClient";
import {
  getVerifiedPlanByToken,
  isValidChecklistToken,
} from "@/lib/plan/service";
import { getWhatsAppProviderMode } from "@/lib/whatsapp/provider";
import type { AlertLanguage } from "@/lib/whatsapp/templates";
import { buildSandboxJoinUrl } from "@/lib/whatsapp/twilio";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "WhatsApp Alerts — Schemio",
  description:
    "Opt in to deterministic WhatsApp alerts for newly published government schemes you verifiably qualify for.",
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

  return (
    <AlertsClient
      planToken={validPlanToken}
      planLanguage={planLanguage}
      providerMode={getWhatsAppProviderMode()}
      sandboxJoinUrl={buildSandboxJoinUrl()}
      sandboxJoinCode={process.env.TWILIO_SANDBOX_JOIN_CODE?.trim() || null}
      showDemoTrigger={process.env.NEXT_PUBLIC_SHOW_DEMO_TRIGGER === "1"}
    />
  );
}
