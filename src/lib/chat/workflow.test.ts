import { describe, expect, it } from "vitest";
import rawDocs from "@/data/documents.json";
import rawPmKisan from "@/data/schemes/pm-kisan.json";
import type { DocumentsMap } from "@/lib/types/documents";
import type { SchemeRuleDocument } from "@/lib/types/rules";
import {
  applyDocumentAvailabilityUpdates,
  applyDocumentVerificationResult,
  buildSchemeChecklist,
  computeUiActions,
  createEmptyWorkflowState,
  hydrateWorkflowState,
  updateApplicationProgress,
} from "./workflow";

const docs = rawDocs as unknown as DocumentsMap;
const pmKisan = rawPmKisan as unknown as SchemeRuleDocument;

describe("copilot persistent workflow state", () => {
  it("keeps availability strictly separate from verification when seeding from facts or manual updates", () => {
    const workflow = hydrateWorkflowState(null, { has_aadhaar: true }, "2026-12-27T10:00:00Z");
    expect(workflow.documentStates.aadhaar_card?.availability).toBe("available");
    expect(workflow.documentStates.aadhaar_card?.verification).toBe("unverified");

    const updated = applyDocumentAvailabilityUpdates(
      workflow,
      [
        { docId: "bank_passbook", availability: "available" },
        { docId: "income_certificate", availability: "missing" },
      ],
      "user_voice",
      "2026-12-27T10:01:00Z"
    );

    expect(updated.workflow.documentStates.bank_passbook?.availability).toBe("available");
    expect(updated.workflow.documentStates.bank_passbook?.verification).toBe("unverified");
    expect(updated.workflow.documentStates.income_certificate?.availability).toBe("missing");
    expect(updated.factPatch.has_income_certificate).toBe(false);
  });

  it("resets verification to unverified if a verified document is later marked missing", () => {
    let wf = createEmptyWorkflowState("2026-12-27T10:00:00Z");
    wf = applyDocumentVerificationResult(
      wf,
      {
        docId: "aadhaar_card",
        verification: "verified",
        fileName: "aadhaar.pdf",
      },
      "2026-12-27T10:02:00Z"
    );
    expect(wf.documentStates.aadhaar_card?.verification).toBe("verified");

    const afterMissing = applyDocumentAvailabilityUpdates(
      wf,
      [{ docId: "aadhaar_card", availability: "missing" }],
      "user_manual",
      "2026-12-27T10:03:00Z"
    ).workflow;

    expect(afterMissing.documentStates.aadhaar_card?.availability).toBe("missing");
    expect(afterMissing.documentStates.aadhaar_card?.verification).toBe("unverified");
  });

  it("builds a DAG-ordered checklist and transitions cleanly to application guide when all docs are available", () => {
    let wf = createEmptyWorkflowState("2026-12-27T10:00:00Z");
    wf = {
      ...wf,
      phase: "document_collection",
      selectedSchemeSlug: pmKisan.slug,
    };

    const initialChecklist = buildSchemeChecklist(
      pmKisan,
      wf,
      {},
      docs,
      new Date("2026-12-27T00:00:00Z")
    );
    expect(initialChecklist.totalCount).toBeGreaterThan(0);
    expect(initialChecklist.allRequiredAvailable).toBe(false);
    expect(initialChecklist.nextUnconfirmedDocId).not.toBeNull();

    // Mark every required document available (without verifying)
    const allUpdates = initialChecklist.items.map((item) => ({
      docId: item.docId,
      availability: "available" as const,
    }));
    wf = applyDocumentAvailabilityUpdates(wf, allUpdates, "user_manual").workflow;

    const readyChecklist = buildSchemeChecklist(
      pmKisan,
      wf,
      {},
      docs,
      new Date("2026-12-27T00:00:00Z")
    );
    expect(readyChecklist.allRequiredAvailable).toBe(true);
    expect(readyChecklist.allRequiredVerified).toBe(false);

    const actions = computeUiActions({
      workflow: wf,
      schemes: [],
      checklist: readyChecklist,
      showSchemeCards: false,
    });
    expect(actions.some((a) => a.type === "show_document_checklist")).toBe(true);
    expect(actions.some((a) => a.type === "show_application_guide")).toBe(true);
  });

  it("tracks per-scheme application steps and reference numbers independently", () => {
    let wf = createEmptyWorkflowState("2026-12-27T10:00:00Z");
    wf = updateApplicationProgress(wf, {
      schemeSlug: "pm-kisan",
      stepIndex: 0,
      completed: true,
    });
    wf = updateApplicationProgress(wf, {
      schemeSlug: "pm-kisan",
      referenceNumber: "PMK-2026-991",
      submissionConfirmed: true,
    });

    expect(wf.applicationProgressByScheme["pm-kisan"]?.completedStepIndices).toEqual([0]);
    expect(wf.applicationProgressByScheme["pm-kisan"]?.referenceNumber).toBe("PMK-2026-991");
    expect(wf.applicationProgressByScheme["pm-kisan"]?.submissionConfirmed).toBe(true);
  });
});
