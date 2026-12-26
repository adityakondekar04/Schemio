import { describe, expect, it } from "vitest";
import {
  type DocumentNode,
  validateDocumentDag,
} from "@/lib/types/documents";

function makeNode(id: string, prerequisites: string[] = []): DocumentNode {
  return {
    id,
    name: `Doc ${id}`,
    factKey: "has_aadhaar",
    prerequisites,
    estimatedDays: 5,
    mode: "online_only",
    modeLabel: "Online",
    portalUrl: "https://myaadhaar.uidai.gov.in",
    isStepZero: false,
  };
}

describe("validateDocumentDag", () => {
  it("returns prerequisite-first topological order for a valid DAG", () => {
    const graph: Record<string, DocumentNode> = {
      income_certificate: makeNode("income_certificate", [
        "aadhaar_card",
        "ration_card",
      ]),
      ration_card: makeNode("ration_card", ["aadhaar_card"]),
      aadhaar_card: makeNode("aadhaar_card"),
    };

    const result = validateDocumentDag(graph);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.topologicalOrder.indexOf("aadhaar_card")).toBeLessThan(
      result.topologicalOrder.indexOf("ration_card")
    );
    expect(result.topologicalOrder.indexOf("ration_card")).toBeLessThan(
      result.topologicalOrder.indexOf("income_certificate")
    );
  });

  it("detects directed cycles via 3-color DFS", () => {
    const graph: Record<string, DocumentNode> = {
      a: makeNode("a", ["b"]),
      b: makeNode("b", ["c"]),
      c: makeNode("c", ["a"]),
    };

    const result = validateDocumentDag(graph);
    expect(result.valid).toBe(false);
    expect(result.topologicalOrder).toEqual([]);
    expect(result.errors.some((e) => e.code === "CYCLE_DETECTED")).toBe(true);
  });

  it("detects missing prerequisites and map key mismatches", () => {
    const graph: Record<string, DocumentNode> = {
      alpha: makeNode("alpha", ["non_existent"]),
      beta_key: makeNode("beta_id"),
    };

    const result = validateDocumentDag(graph);
    expect(result.valid).toBe(false);
    expect(
      result.errors.some((e) => e.code === "MISSING_PREREQUISITE")
    ).toBe(true);
    expect(result.errors.some((e) => e.code === "KEY_MISMATCH")).toBe(true);
  });
});
