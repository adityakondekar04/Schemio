import type { Metadata } from "next";
import { AuthSplitView } from "@/components/AuthSplitView";

export const metadata: Metadata = {
  title: "Sign in — Schemio",
  description:
    "Sign in to Schemio to access saved scheme checks, ordered document checklists, and WhatsApp alerts.",
};

export default function SignInPage() {
  return <AuthSplitView mode="signin" />;
}
