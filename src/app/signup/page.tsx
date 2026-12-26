import type { Metadata } from "next";
import { SignUpFlow } from "@/components/SignUpFlow";

export const metadata: Metadata = {
  title: "Create account — Schemio",
  description:
    "Create a Schemio account with just the basics. Complete your eligibility profile and document checklist anytime after.",
};

export default function SignUpPage() {
  return <SignUpFlow />;
}
