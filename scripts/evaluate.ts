import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import {
  DEFAULT_EVALUATE_DATE,
  getValidatedDocuments,
  runEvaluation,
} from "../src/lib/evaluate/runner";
import { getActiveSchemes } from "../src/lib/schemes/repository";
import {
  createSchemeRuleDocumentSchema,
  type SchemeRuleDocument,
} from "../src/lib/types/rules";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });
dotenv.config();

function loadFixtureSchemes(): SchemeRuleDocument[] {
  const docs = getValidatedDocuments();
  const schema = createSchemeRuleDocumentSchema(new Set(Object.keys(docs)));
  const schemesDir = path.resolve(process.cwd(), "src/data/schemes");
  const files = readdirSync(schemesDir)
    .filter((f) => f.endsWith(".json"))
    .sort();

  const loaded: SchemeRuleDocument[] = [];
  for (const file of files) {
    const raw = JSON.parse(readFileSync(path.join(schemesDir, file), "utf8"));
    const parsed = schema.parse(raw);
    if (parsed.tags.includes("demo-unpublished")) {
      continue;
    }
    loaded.push(parsed);
  }
  return loaded;
}

async function resolveSchemes(): Promise<{
  schemes: SchemeRuleDocument[];
  source: "database" | "corpus";
}> {
  if (process.env.DATABASE_URL?.trim()) {
    try {
      const records = await getActiveSchemes();
      if (records.length > 0) {
        return {
          schemes: records.map((r) => r.doc),
          source: "database",
        };
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`[evaluate] DB unavailable (${message}); falling back to JSON corpus.`);
    }
  }

  return {
    schemes: loadFixtureSchemes(),
    source: "corpus",
  };
}

async function main() {
  const { schemes, source } = await resolveSchemes();
  const report = await runEvaluation({
    schemes,
    today: DEFAULT_EVALUATE_DATE,
  });

  console.log("");
  console.log(
    `Schemio 5-Persona Evaluation (${source}, ${report.schemeCount} schemes, ref date ${report.generatedAt.slice(0, 10)})`
  );
  console.log("=".repeat(84));
  console.table(
    report.results.map((r) => ({
      Persona: r.personaId,
      Lang: r.language.toUpperCase(),
      Status: r.passed ? "PASS" : "FAIL",
      Assertions: `${r.assertions.filter((a) => a.pass).length}/${r.assertions.length}`,
      Questions: `${r.questionsAsked}/${r.maxQuestions}`,
      Citations: `${r.citationCoverage.cited}/${r.citationCoverage.total} (${r.citationCoverage.pct}%)`,
      Unverified: r.citationCoverage.unverified,
    }))
  );

  console.log(
    `Summary: ${report.passed}/${report.total} personas | ${report.assertionsPassed}/${report.assertionsTotal} assertions | avg questions ${report.avgQuestions} | citation coverage ${report.citationCoveragePct}%`
  );
  if (report.unverifiedCitations > 0) {
    console.log(`Unverified citations flagged: ${report.unverifiedCitations}`);
  }

  const failures = report.results.flatMap((r) =>
    r.assertions
      .filter((a) => !a.pass)
      .map((a) => ({ personaId: r.personaId, ...a }))
  );

  if (failures.length > 0) {
    console.error("\nFailed assertions:");
    for (const f of failures) {
      console.error(
        `  - [${f.personaId}] ${f.id}: ${f.label} | expected ${JSON.stringify(f.expected)}, got ${JSON.stringify(f.actual)}`
      );
    }
    process.exit(1);
  }

  console.log("\nAll assertions passed.");
  process.exit(0);
}

main().catch((err) => {
  console.error("[evaluate] Fatal error:", err);
  process.exit(1);
});
