import type { Metadata } from "next";
import { EvaluateWorkspace } from "@/components/EvaluateWorkspace";

export const metadata: Metadata = {
  title: "Evaluation sandbox — Schemio",
  description:
    "Deterministic 5-persona QA suite proving Schemio rule verdicts, citation coverage, Step-0 plan ordering, and adaptive question efficiency.",
};

export default function EvaluatePage() {
  return <EvaluateWorkspace />;
}
