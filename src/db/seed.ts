import "dotenv/config";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Prisma, PrismaClient } from "@prisma/client";
import { DocumentsMapSchema } from "@/lib/types/documents";
import { PersonasFileSchema } from "@/lib/types/personas";
import { QuestionsMapSchema } from "@/lib/types/questions";
import {
  collectPredicates,
  createSchemeRuleDocumentSchema,
  type SchemeRuleDocument,
} from "@/lib/types/rules";

const DATA_DIR = path.resolve(process.cwd(), "src/data");
const SCHEMES_DIR = path.join(DATA_DIR, "schemes");

function readJsonFile(filePath: string): unknown {
  const raw = readFileSync(filePath, "utf8");
  try {
    return JSON.parse(raw) as unknown;
  } catch (err) {
    throw new Error(
      `Invalid JSON in ${path.relative(process.cwd(), filePath)}: ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }
}

function formatZodError(fileLabel: string, issues: { path: PropertyKey[]; message: string }[]): string {
  const first = issues[0];
  const issuePath = first?.path.map(String).join(".") || "<root>";
  const all = issues
    .slice(0, 5)
    .map((i) => `  - ${i.path.map(String).join(".") || "<root>"}: ${i.message}`)
    .join("\n");
  return `Schema validation failed in ${fileLabel} (first error at "${issuePath}"):\n${all}`;
}

async function seed() {
  // 1. Validate documents.json (including 3-color DFS cycle check)
  const documentsPath = path.join(DATA_DIR, "documents.json");
  const docsParsed = DocumentsMapSchema.safeParse(readJsonFile(documentsPath));
  if (!docsParsed.success) {
    throw new Error(
      formatZodError("src/data/documents.json", docsParsed.error.issues)
    );
  }
  const validDocumentIds = new Set(Object.keys(docsParsed.data));

  // 2. Validate questions.json
  const questionsPath = path.join(DATA_DIR, "questions.json");
  const questionsParsed = QuestionsMapSchema.safeParse(
    readJsonFile(questionsPath)
  );
  if (!questionsParsed.success) {
    throw new Error(
      formatZodError("src/data/questions.json", questionsParsed.error.issues)
    );
  }

  // 3. Validate personas.json
  const personasPath = path.join(DATA_DIR, "personas.json");
  const personasParsed = PersonasFileSchema.safeParse(
    readJsonFile(personasPath)
  );
  if (!personasParsed.success) {
    throw new Error(
      formatZodError("src/data/personas.json", personasParsed.error.issues)
    );
  }

  // 4. Validate every scheme JSON file against documents DAG + canonical FactKeys
  const schemeSchema = createSchemeRuleDocumentSchema(validDocumentIds);
  const schemeFiles = readdirSync(SCHEMES_DIR)
    .filter((file) => file.endsWith(".json"))
    .sort();

  if (schemeFiles.length === 0) {
    throw new Error("No scheme JSON files found in src/data/schemes/.");
  }

  const schemes: { file: string; doc: SchemeRuleDocument; isActive: boolean }[] =
    [];

  for (const file of schemeFiles) {
    const filePath = path.join(SCHEMES_DIR, file);
    const parsed = schemeSchema.safeParse(readJsonFile(filePath));
    if (!parsed.success) {
      throw new Error(
        formatZodError(`src/data/schemes/${file}`, parsed.error.issues)
      );
    }
    const doc = parsed.data;
    const expectedFile = `${doc.slug}.json`;
    if (file !== expectedFile) {
      throw new Error(
        `Scheme filename mismatch: src/data/schemes/${file} declares slug "${doc.slug}" (expected "${expectedFile}").`
      );
    }
    const isActive = !doc.tags.includes("demo-unpublished");
    schemes.push({ file, doc, isActive });
  }

  // 5. Idempotent transactional upsert keyed on (slug, version)
  const prisma = new PrismaClient();
  try {
    await prisma.$transaction(async (tx) => {
      for (const { doc, isActive } of schemes) {
        const metadataPayload = {
          department: doc.department,
          benefitSummary: doc.benefitSummary,
          applicationMode: doc.applicationMode,
          officialPortalUrl: doc.officialPortalUrl,
          ...(doc.deadline ? { deadline: doc.deadline } : {}),
          tags: doc.tags,
          alternativeSchemeSlugs: doc.alternativeSchemeSlugs,
          metadata: doc.metadata ?? {},
          ...(doc.note ? { note: doc.note } : {}),
        };

        await tx.scheme.upsert({
          where: {
            slug_version: {
              slug: doc.slug,
              version: doc.version,
            },
          },
          create: {
            slug: doc.slug,
            name: doc.name,
            localizedNames: doc.localizedNames as Prisma.InputJsonValue,
            level: doc.level,
            state: doc.state ?? null,
            version: doc.version,
            lastVerifiedDate: new Date(`${doc.lastVerifiedDate}T00:00:00.000Z`),
            rulesJson: doc.rules as unknown as Prisma.InputJsonValue,
            documentsJson: doc.requiredDocuments as Prisma.InputJsonValue,
            metadataJson: metadataPayload as unknown as Prisma.InputJsonValue,
            isActive,
          },
          update: {
            name: doc.name,
            localizedNames: doc.localizedNames as Prisma.InputJsonValue,
            level: doc.level,
            state: doc.state ?? null,
            lastVerifiedDate: new Date(`${doc.lastVerifiedDate}T00:00:00.000Z`),
            rulesJson: doc.rules as unknown as Prisma.InputJsonValue,
            documentsJson: doc.requiredDocuments as Prisma.InputJsonValue,
            metadataJson: metadataPayload as unknown as Prisma.InputJsonValue,
            isActive,
          },
        });
      }
    });

    // 6. Print structured summary table
    const summary = schemes.map(({ doc, isActive }) => {
      const predicates = collectPredicates(doc.rules);
      const unverified = predicates.filter(
        (p) => p.predicate.citation.unverified === true
      ).length;
      return {
        slug: doc.slug,
        version: doc.version,
        active: isActive,
        predicates: predicates.length,
        unverified,
      };
    });

    console.log(
      `Validated ${Object.keys(docsParsed.data).length} documents, ${
        Object.keys(questionsParsed.data).length
      } questions, ${personasParsed.data.length} personas.`
    );
    console.table(summary);
    const activeCount = summary.filter((s) => s.active).length;
    console.log(
      `Seeded ${summary.length} schemes (${activeCount} active, ${
        summary.length - activeCount
      } inactive demo).`
    );
  } finally {
    await prisma.$disconnect();
  }
}

seed().catch((err) => {
  console.error("\nSeed failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
