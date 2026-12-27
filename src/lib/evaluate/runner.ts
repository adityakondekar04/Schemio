import rawDocuments from "@/data/documents.json";
import rawPersonas from "@/data/personas.json";
import rawQuestions from "@/data/questions.json";
import {
  buildActionPlan,
  categorizePivots,
  evaluateSchemes,
  formatQuestionForDisplay,
  selectNextQuestions,
  type ActionPlan,
  type CategorizedPivots,
  type LocalizedQuestionDisplay,
  type NextQuestion,
  type SchemeEvaluation,
  type SupportedLanguage,
} from "@/lib/engine";
import { DocumentsMapSchema, type DocumentsMap } from "@/lib/types/documents";
import type { FactKey, UserProfileFacts } from "@/lib/types/facts";
import {
  PersonasFileSchema,
  type Persona,
  type Verdict,
} from "@/lib/types/personas";
import { QuestionsMapSchema, type QuestionsMap } from "@/lib/types/questions";
import type { SchemeRuleDocument } from "@/lib/types/rules";

export interface FactBundleOptions {
  asked?: readonly FactKey[];
  maxQuestions?: number;
  language?: SupportedLanguage;
  caregiverMode?: boolean;
}

export interface FactBundleResult {
  evaluations: SchemeEvaluation[];
  nextQuestions: NextQuestion[];
  localizedQuestions: LocalizedQuestionDisplay[];
  pivots: CategorizedPivots;
  actionPlans: Record<string, ActionPlan>;
  summary: {
    eligible: number;
    ineligible: number;
    insufficientInfo: number;
  };
}

export interface PersonaAssertionResult {
  slug: string;
  expected: Verdict;
  actual: Verdict | "MISSING";
  passed: boolean;
}

export interface PersonaRunReport {
  id: string;
  name: string;
  passed: boolean;
  verdictAssertions: PersonaAssertionResult[];
  missingCitations: string[];
  questionCount: number;
  maxQuestions: number;
  nextQuestionFacts: FactKey[];
  actionPlans: Record<string, ActionPlan>;
  pivots: CategorizedPivots;
}

export interface PersonaSuiteMetrics {
  totalPersonas: number;
  passedPersonas: number;
  totalVerdictChecks: number;
  passedVerdictChecks: number;
  verdictAccuracy: number;
  falsePositives: number;
  totalCitationChecks: number;
  passedCitationChecks: number;
  citationRecall: number;
  allPassed: boolean;
}

export interface PersonaSuiteReport {
  evaluatedAt: string;
  schemeCount: number;
  metrics: PersonaSuiteMetrics;
  personas: PersonaRunReport[];
}

export function getValidatedDocuments(): DocumentsMap {
  return DocumentsMapSchema.parse(rawDocuments);
}

export function getValidatedQuestions(): QuestionsMap {
  return QuestionsMapSchema.parse(rawQuestions);
}

export function getValidatedPersonas(): Persona[] {
  return PersonasFileSchema.parse(rawPersonas);
}

/**
 * Orchestrates the full deterministic engine pipeline for a single user fact set:
 * tri-state evaluation -> adaptive info-gain questions -> categorized pivots ->
 * DAG action plans for every ELIGIBLE scheme.
 */
export function evaluateFactBundle(
  facts: Readonly<UserProfileFacts>,
  schemes: readonly SchemeRuleDocument[],
  docs: Readonly<DocumentsMap>,
  questions: Readonly<QuestionsMap>,
  today: Date,
  options: FactBundleOptions = {}
): FactBundleResult {
  const evaluations = evaluateSchemes(facts, schemes);
  const nextQuestions = selectNextQuestions(evaluations, schemes, questions, {
    max: options.maxQuestions ?? 3,
    asked: options.asked,
  });

  const language = options.language ?? "en";
  const caregiverMode = options.caregiverMode ?? false;
  const localizedQuestions = nextQuestions.map((q) =>
    formatQuestionForDisplay(q, schemes, { language, caregiverMode })
  );

  const pivots = categorizePivots(evaluations, schemes);

  const schemeBySlug = new Map(schemes.map((s) => [s.slug, s]));
  const actionPlans: Record<string, ActionPlan> = {};

  let eligible = 0;
  let ineligible = 0;
  let insufficientInfo = 0;

  for (const evaluation of evaluations) {
    if (evaluation.verdict === "ELIGIBLE") {
      eligible += 1;
      const scheme = schemeBySlug.get(evaluation.slug);
      if (scheme) {
        actionPlans[scheme.slug] = buildActionPlan(scheme, facts, docs, today);
      }
    } else if (evaluation.verdict === "INELIGIBLE") {
      ineligible += 1;
    } else {
      insufficientInfo += 1;
    }
  }

  return {
    evaluations,
    nextQuestions,
    localizedQuestions,
    pivots,
    actionPlans,
    summary: {
      eligible,
      ineligible,
      insufficientInfo,
    },
  };
}

/**
 * Runs the curated 5-persona deterministic QA benchmark suite against a scheme set
 * and aggregates verdict accuracy, citation recall, and false-positive counts.
 */
export function runPersonaSuite(
  schemes: readonly SchemeRuleDocument[],
  options: {
    today?: Date;
    personas?: readonly Persona[];
    docs?: Readonly<DocumentsMap>;
    questions?: Readonly<QuestionsMap>;
  } = {}
): PersonaSuiteReport {
  const today = options.today ?? new Date("2026-12-27T00:00:00.000Z");
  const personas = options.personas ?? getValidatedPersonas();
  const docs = options.docs ?? getValidatedDocuments();
  const questions = options.questions ?? getValidatedQuestions();

  let totalVerdictChecks = 0;
  let passedVerdictChecks = 0;
  let falsePositives = 0;
  let totalCitationChecks = 0;
  let passedCitationChecks = 0;

  const reports: PersonaRunReport[] = [];

  for (const persona of personas) {
    const bundle = evaluateFactBundle(
      persona.facts,
      schemes,
      docs,
      questions,
      today,
      {
        maxQuestions: persona.maxQuestions,
        language: persona.language,
        caregiverMode: persona.caregiverMode,
      }
    );

    const evalBySlug = new Map(bundle.evaluations.map((e) => [e.slug, e]));
    const verdictAssertions: PersonaAssertionResult[] = [];

    for (const [slug, expected] of Object.entries(persona.expected)) {
      totalVerdictChecks += 1;
      const actual = evalBySlug.get(slug)?.verdict ?? "MISSING";
      const passed = actual === expected;
      if (passed) {
        passedVerdictChecks += 1;
      } else if (expected === "INELIGIBLE" && actual === "ELIGIBLE") {
        falsePositives += 1;
      }
      verdictAssertions.push({ slug, expected, actual, passed });
    }

    const citedIds = new Set<string>();
    for (const evaluation of bundle.evaluations) {
      for (const item of evaluation.passed) citedIds.add(item.predicate.id);
      for (const item of evaluation.failed.hardExclusions) {
        citedIds.add(item.predicate.id);
      }
      for (const item of evaluation.failed.fixableGaps) {
        citedIds.add(item.predicate.id);
      }
    }

    const missingCitations: string[] = [];
    for (const mustCiteId of persona.mustCite) {
      totalCitationChecks += 1;
      if (citedIds.has(mustCiteId)) {
        passedCitationChecks += 1;
      } else {
        missingCitations.push(mustCiteId);
      }
    }

    const questionCount = bundle.nextQuestions.length;
    const passed =
      verdictAssertions.every((a) => a.passed) &&
      missingCitations.length === 0 &&
      questionCount <= persona.maxQuestions;

    reports.push({
      id: persona.id,
      name: persona.name,
      passed,
      verdictAssertions,
      missingCitations,
      questionCount,
      maxQuestions: persona.maxQuestions,
      nextQuestionFacts: bundle.nextQuestions.map((q) => q.fact),
      actionPlans: bundle.actionPlans,
      pivots: bundle.pivots,
    });
  }

  const passedPersonas = reports.filter((r) => r.passed).length;

  return {
    evaluatedAt: today.toISOString(),
    schemeCount: schemes.length,
    metrics: {
      totalPersonas: reports.length,
      passedPersonas,
      totalVerdictChecks,
      passedVerdictChecks,
      verdictAccuracy:
        totalVerdictChecks > 0 ? passedVerdictChecks / totalVerdictChecks : 1,
      falsePositives,
      totalCitationChecks,
      passedCitationChecks,
      citationRecall:
        totalCitationChecks > 0
          ? passedCitationChecks / totalCitationChecks
          : 1,
      allPassed: passedPersonas === reports.length,
    },
    personas: reports,
  };
}
