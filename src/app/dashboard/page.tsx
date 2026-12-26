import type { Metadata } from "next";
import { DashboardWorkspace } from "@/components/DashboardWorkspace";

export const metadata: Metadata = {
  title: "Dashboard — Schemio",
  description:
    "Browse verified government schemes, inspect eligibility citations and document checklists, and jump straight to official portals.",
};

export default function DashboardPage() {
  return <DashboardWorkspace />;
}
