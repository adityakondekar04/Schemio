import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import rawDocuments from "@/data/documents.json";
import rawPersonas from "@/data/personas.json";
import rawQuestions from "@/data/questions.json";
import { DocumentsMapSchema, type DocumentsMap } from "@/lib/types/documents";
import { PersonasFileSchema, type Persona } from "@/lib/types/personas";
import { QuestionsMapSchema, type QuestionsMap } from "@/lib/types/questions";
import {
  createSchemeRuleDocumentSchema,
  type SchemeRuleDocument,
} from "@/lib/types/rules";

const SCHEMES_DIR = path.resolve(process.cwd(), "src/data/schemes");

export function loadDocumentsFixture(): DocumentsMap {
  return DocumentsMapSchema.parse(rawDocuments);
}

export function loadQuestionsFixture(): QuestionsMap {
  return QuestionsMapSchema.parse(rawQuestions);
}

export function loadPersonasFixture(): Persona[] {
  return PersonasFileSchema.parse(rawPersonas);
}

export function loadSchemeFixtures(): SchemeRuleDocument[] {
  const docs = loadDocumentsFixture();
  const schema = createSchemeRuleDocumentSchema(new Set(Object.keys(docs)));
  const files = readdirSync(SCHEMES_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort();

  return files.map((file) => {
    const raw = JSON.parse(readFileSync(path.join(SCHEMES_DIR, file), "utf8"));
    return schema.parse(raw);
  });
}

export function loadSchemeBySlug(slug: string): SchemeRuleDocument {
  const match = loadSchemeFixtures().find((s) => s.slug === slug);
  if (!match) {
    throw new Error(`Scheme fixture not found for slug "${slug}".`);
  }
  return match;
}

export function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    Object.freeze(value);
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}
