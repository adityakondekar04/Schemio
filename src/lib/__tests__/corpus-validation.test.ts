import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import rawDocuments from "@/data/documents.json";
import rawPersonas from "@/data/personas.json";
import rawQuestions from "@/data/questions.json";
import {
  DocumentsMapSchema,
  validateDocumentDag,
} from "@/lib/types/documents";
import { PersonasFileSchema } from "@/lib/types/personas";
import { QuestionsMapSchema } from "@/lib/types/questions";
import {
  collectPredicates,
  createSchemeRuleDocumentSchema,
} from "@/lib/types/rules";

const SCHEMES_DIR = path.resolve(process.cwd(), "src/data/schemes");

describe("Shift 02 curated corpus validation", () => {
  it("validates documents.json as an acyclic DAG with Step-0 UDID & DBT seeding", () => {
    const docs = DocumentsMapSchema.parse(rawDocuments);
    const dag = validateDocumentDag(docs);
    expect(dag.valid).toBe(true);
    expect(docs.udid_card?.isStepZero).toBe(true);
    expect(docs.aadhaar_bank_seeding?.isStepZero).toBe(true);
    expect(Object.keys(docs).length).toBeGreaterThanOrEqual(13);
  });

  it("validates questions.json with EN/HI/MR and caregiver prompts for all 15 required facts", () => {
    const questions = QuestionsMapSchema.parse(rawQuestions);
    const requiredFacts = [
      "disability_percentage",
      "has_disability",
      "annual_family_income_inr",
      "age",
      "state",
      "occupation",
      "owns_four_wheeler",
      "is_income_tax_payer",
      "has_govt_employee_in_family",
      "receiving_other_state_pension",
      "months_since_last_aid_received",
      "has_udid_card",
      "has_aadhaar_bank_seeded",
      "owns_agricultural_land",
      "gender",
    ];
    for (const fact of requiredFacts) {
      expect(questions[fact]).toBeDefined();
      expect(questions[fact]!.chips.length).toBeLessThanOrEqual(4);
    }
  });

  it("validates all 10 scheme JSON files, cross-references documents, and confirms persona mustCite IDs", () => {
    const docs = DocumentsMapSchema.parse(rawDocuments);
    const schema = createSchemeRuleDocumentSchema(new Set(Object.keys(docs)));
    const files = readdirSync(SCHEMES_DIR)
      .filter((f) => f.endsWith(".json"))
      .sort();

    expect(files).toHaveLength(10);

    const allPredicateIds = new Set<string>();
    const schemeSlugs = new Set<string>();
    let demoIsUnpublished = false;

    for (const file of files) {
      const content = JSON.parse(
        readFileSync(path.join(SCHEMES_DIR, file), "utf8")
      );
      const doc = schema.parse(content);
      expect(file).toBe(`${doc.slug}.json`);
      schemeSlugs.add(doc.slug);

      if (doc.slug === "demo-mh-pwd-skill-grant") {
        expect(doc.metadata?.isDemo).toBe(true);
        expect(doc.tags).toContain("demo-unpublished");
        demoIsUnpublished = true;
      }

      for (const { predicate } of collectPredicates(doc.rules)) {
        allPredicateIds.add(predicate.id);
      }
    }

    expect(demoIsUnpublished).toBe(true);

    const personas = PersonasFileSchema.parse(rawPersonas);
    expect(personas).toHaveLength(5);
    for (const persona of personas) {
      for (const slug of Object.keys(persona.expected)) {
        expect(schemeSlugs.has(slug)).toBe(true);
      }
      for (const citeId of persona.mustCite) {
        expect(allPredicateIds.has(citeId)).toBe(true);
      }
    }
  });
});
