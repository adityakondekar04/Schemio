import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PlanDocumentView } from "@/components/plan/PlanDocumentView";
import { getVerifiedPlanByToken } from "@/lib/plan/service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your verified action plan — Schemio",
  description:
    "Printable, rule-verified government scheme checklist with ordered prerequisites and official portal links.",
  robots: { index: false, follow: false },
};

export default async function VerifiedPlanPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const payload = await getVerifiedPlanByToken(token);

  if (!payload) {
    notFound();
  }

  const alertsEnabled = process.env.NEXT_PUBLIC_ALERTS_ENABLED !== "false";

  return (
    <PlanDocumentView
      token={token}
      payload={payload}
      alertsEnabled={alertsEnabled}
    />
  );
}
