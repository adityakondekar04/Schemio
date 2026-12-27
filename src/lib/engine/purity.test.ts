import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  deepFreeze,
  loadDocumentsFixture,
  loadPersonasFixture,
  loadQuestionsFixture,
  loadSchemeFixtures,
} from "@/lib/__tests__/fixtures";
import {
  buildActionPlan,
  evaluateSchemes,
  findPivots,
  selectNextQuestions,
} from "./index";

const ENGINE_DIR = path.resolve(process.cwd(), "src/lib/engine");

describe("Engine Purity, Determinism & 5-Persona QA Regression Suite", () => {
  it("enforces zero forbidden imports or non-deterministic I/O inside src/lib/engine/", () => {
    const engineFiles = readdirSync(ENGINE_DIR)
      .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
      .sort();

    expect(engineFiles.length).toBeGreaterThanOrEqual(6);

    const forbiddenPatterns: { label: string; regex: RegExp }[] = [
      { label: "@/db import", regex: /from\s+["']@\/db/ },
      { label: "prisma import", regex: /from\s+["'][^"']*prisma/i },
      { label: "openai import", regex: /from\s+["']openai/ },
      { label: "twilio import", regex: /from\s+["']twilio/ },
      { label: "next import", regex: /from\s+["']next(?:\/|["'])/ },
      { label: "node:fs import", regex: /from\s+["']node:fs["']/ },
      { label: "global fetch() call", regex: /\bfetch\s*\(/ },
      { label: "Date.now() call", regex: /\bDate\.now\s*\(/ },
      { label: "zero-arg new Date() call", regex: /\bnew\s+Date\s*\(\s*\)/ },
    ];

    for (const file of engineFiles) {
      const rawSource = readFileSync(path.join(ENGINE_DIR, file), "utf8");
      const sourceWithoutComments = rawSource
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");

      for (const { label, regex } of forbiddenPatterns) {
        expect(
          regex.test(sourceWithoutComments),
          `Purity violation in src/lib/engine/${file}: found ${label}`
        ).toBe(false);
      }
    }
  });

  it("produces deep-equal, JSON-serializable outputs on repeated runs without mutating frozen inputs", () => {
    const schemes = deepFreeze(loadSchemeFixtures());
    const docs = deepFreeze(loadDocumentsFixture());
    const questions = deepFreeze(loadQuestionsFixture());
    const facts = deepFreeze({
      age: 35,
      state: "Maharashtra",
      disability_percentage: 60,
      has_disability: true,
      income_band: "under_1l" as const,
      has_aadhaar: true,
      has_udid_card: false,
    });
    const today = new Date("2026-12-27T00:00:00.000Z");

    const run1 = {
      evals: evaluateSchemes(facts, schemes),
    };
    const run2 = {
      evals: evaluateSchemes(facts, schemes),
    };
    expect(run1.evals).toEqual(run2.evals);

    const next1 = selectNextQuestions(run1.evals, schemes, questions, {
      max: 3,
    });
    const next2 = selectNextQuestions(run2.evals, schemes, questions, {
      max: 3,
    });
    expect(next1).toEqual(next2);

    const pivots1 = findPivots(run1.evals, schemes);
    const pivots2 = findPivots(run2.evals, schemes);
    expect(pivots1).toEqual(pivots2);

    const plan1 = buildActionPlan(schemes[0]!, facts, docs, today);
    const plan2 = buildActionPlan(schemes[0]!, facts, docs, today);
    expect(plan1).toEqual(plan2);

    // Proof traces & action plans must survive JSON serialization for DB audit persistence
    expect(JSON.parse(JSON.stringify(run1.evals))).toEqual(run1.evals);
    expect(JSON.parse(JSON.stringify(plan1))).toEqual(plan1);
  });

  it("matches all 5 QA personas (expected verdicts, mustCite predicate IDs, and <= maxQuestions)", () => {
    const schemes = loadSchemeFixtures();
    const questions = loadQuestionsFixture();
    const personas = loadPersonasFixture();

    expect(personas).toHaveLength(5);

    for (const persona of personas) {
      const evals = evaluateSchemes(persona.facts, schemes);
      const evalBySlug = new Map(evals.map((e) => [e.slug, e]));

      for (const [slug, expectedVerdict] of Object.entries(persona.expected)) {
        const actual = evalBySlug.get(slug);
        expect(
          actual?.verdict,
          `Persona "${persona.id}" mismatch on scheme "${slug}"`
        ).toBe(expectedVerdict);
      }

      const citedIds = new Set<string>();
      for (const evaluation of evals) {
        for (const p of evaluation.passed) citedIds.add(p.predicate.id);
        for (const p of evaluation.failed.hardExclusions)
          citedIds.add(p.predicate.id);
        for (const p of evaluation.failed.fixableGaps)
          citedIds.add(p.predicate.id);
      }

      for (const mustCiteId of persona.mustCite) {
        expect(
          citedIds.has(mustCiteId),
          `Persona "${persona.id}" missing required citation "${mustCiteId}"`
        ).toBe(true);
      }

      const nextQuestions = selectNextQuestions(evals, schemes, questions, {
        max: persona.maxQuestions,
      });
      expect(nextQuestions.length).toBeLessThanOrEqual(persona.maxQuestions);
      expect(new Set(nextQuestions.map((q) => q.fact)).size).toBe(
        nextQuestions.length
      );
    }
  });
});
