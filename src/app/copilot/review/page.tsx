import type { Metadata } from "next";
import { ReviewGate } from "@/components/plan/ReviewGate";

export const metadata: Metadata = {
  title: "Review & approve facts — Schemio",
  description:
    "Verify every eligibility detail before Schemio builds your deterministic, printable action plan.",
  robots: { index: false, follow: false },
};

export default function CopilotReviewPage() {
  return <ReviewGate />;
}
