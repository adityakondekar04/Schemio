import { describe, expect, it } from "vitest";
import { extractDocumentIntents } from "./document-nlu";

describe("conversational document NLU", () => {
  it("extracts multiple available and missing documents in a single natural utterance", () => {
    const res = extractDocumentIntents({
      message:
        "I have Aadhaar, PAN and my bank passbook, but I don't have an income certificate.",
    });

    const byId = Object.fromEntries(
      res.updates.map((u) => [u.docId, u.availability])
    );
    expect(byId.aadhaar_card).toBe("available");
    expect(byId.bank_passbook).toBe("available");
    expect(byId.income_certificate).toBe("missing");
    expect(res.ambiguousDocIds).toEqual([]);
  });

  it("handles one-by-one Yes / No confirmation for the currently asked document", () => {
    const yesRes = extractDocumentIntents({
      message: "Yes",
      activeQuestionDocId: "aadhaar_card",
    });
    expect(yesRes.updates).toHaveLength(1);
    expect(yesRes.updates[0]?.docId).toBe("aadhaar_card");
    expect(yesRes.updates[0]?.availability).toBe("available");

    const noRes = extractDocumentIntents({
      message: "No, I don't have it",
      activeQuestionDocId: "income_certificate",
    });
    expect(noRes.updates).toHaveLength(1);
    expect(noRes.updates[0]?.docId).toBe("income_certificate");
    expect(noRes.updates[0]?.availability).toBe("missing");
  });

  it("flags ambiguous answers for clarification instead of assuming availability", () => {
    const res = extractDocumentIntents({
      message: "I think I have it",
      activeQuestionDocId: "income_certificate",
    });
    expect(res.updates).toEqual([]);
    expect(res.ambiguousDocIds).toEqual(["income_certificate"]);
  });

  it("detects Hindi/Marathi responses and how-to-obtain questions", () => {
    const hiYes = extractDocumentIntents({
      message: "हाँ",
      activeQuestionDocId: "ration_card",
    });
    expect(hiYes.updates[0]?.availability).toBe("available");

    const howTo = extractDocumentIntents({
      message: "How do I get an income certificate?",
      activeQuestionDocId: "income_certificate",
    });
    expect(howTo.askingHowToObtainDocId).toBe("income_certificate");
  });
});
