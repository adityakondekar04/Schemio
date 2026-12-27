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

export const DEFAULT_EVALUATE_DATE = new Date("2026-12-31T00:00:00.000Z");

const ALLOWED_EVALUATION_KEYS = new Set([
  "slug",
  "version",
  "verdict",
  "passed",
  "failed",
  "unknown",
]);

export interface Assertion {
  id: string;
  label: string;
  pass: boolean;
  expected?: unknown;
  actual?: unknown;
}

export interface SimulationStep {
  step: number;
  fact: FactKey;
  prompt: string;
  score: number;
  blockedSchemes: string[];
  oracleValue: unknown;
  answered: boolean;
}

export interface CitationDetail {
  schemeSlug: string;
  predicateId: string;
  outcome: "passed" | "hard_exclusion" | "fixable_gap";
  clauseId: string;
  summary: string;
  sourceTitle: string;
  sourceUrl: string;
  verifiedDate: string;
  unverified: boolean;
}

export interface PersonaResult {
  personaId: string;
  name: string;
  description: string;
  language: SupportedLanguage;
  caregiverMode: boolean;
  openingMessage: string;
  facts: Partial<UserProfileFacts>;
  expected: Record<string, Verdict>;
  assertions: Assertion[];
  passed: boolean;
  questionsAsked: number;
  maxQuestions: number;
  simulationTrace: SimulationStep[];
  citationCoverage: {
    cited: number;
    total: number;
    unverified: number;
    pct: number;
  };
  citations: CitationDetail[];
  evaluations: SchemeEvaluation[];
  plans: ActionPlan[];
  pivots: CategorizedPivots;
  trace: {
    deterministicMatch: boolean;
    zeroAiFields: boolean;
    eligibleCount: number;
    ineligibleCount: number;
    insufficientInfoCount: number;
  };
}

export interface EvaluateReport {
  passed: number;
  total: number;
  assertionsPassed: number;
  assertionsTotal: number;
  avgQuestions: number;
  citationCoveragePct: number;
  unverifiedCitations: number;
  generatedAt: string;
  schemeCount: number;
  results: PersonaResult[];
}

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
  avgQuestions: number;
  citationCoveragePct: number;
  unverifiedCitations: number;
  allPassed: boolean;
}

export interface PersonaSuiteReport extends EvaluateReport {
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

function collectCitations(evaluations: readonly SchemeEvaluation[]): {
  details: CitationDetail[];
  cited: number;
  total: number;
  unverified: number;
  pct: number;
} {
  const details: CitationDetail[] = [];
  let cited = 0;
  let total = 0;
  let unverified = 0;

  for (const ev of evaluations) {
    const groups: Array<{
      outcome: CitationDetail["outcome"];
      items: SchemeEvaluation["passed"];
    }> = [
      { outcome: "passed", items: ev.passed },
      { outcome: "hard_exclusion", items: ev.failed.hardExclusions },
      { outcome: "fixable_gap", items: ev.failed.fixableGaps },
    ];

    for (const group of groups) {
      for (const item of group.items) {
        total += 1;
        const c = item.predicate.citation;
        const hasCitation =
          Boolean(c?.sourceUrl?.trim()) && Boolean(c?.verifiedDate?.trim());
        if (hasCitation) {
          cited += 1;
        }
        const isUnverified = c?.unverified === true;
        if (isUnverified) {
          unverified += 1;
        }
        details.push({
          schemeSlug: ev.slug,
          predicateId: item.predicate.id,
          outcome: group.outcome,
          clauseId: c?.clauseId ?? "MISSING",
          summary: c?.summary ?? "",
          sourceTitle: c?.sourceTitle ?? "",
          sourceUrl: c?.sourceUrl ?? "",
          verifiedDate: c?.verifiedDate ?? "",
          unverified: isUnverified,
        });
      }
    }
  }

  const pct = total > 0 ? Math.round((cited / total) * 1000) / 10 : 100;
  return { details, cited, total, unverified, pct };
}

function simulateQuestions(
  persona: Persona,
  schemes: readonly SchemeRuleDocument[],
  questions: Readonly<QuestionsMap>
): { steps: SimulationStep[]; askedCount: number } {
  const currentFacts: Record<string, unknown> = {
    ...(persona.openingFacts ?? persona.facts),
  };
  const asked: FactKey[] = [];
  const steps: SimulationStep[] = [];
  let askedCount = 0;

  for (let loop = 0; loop < 5; loop += 1) {
    const evals = evaluateSchemes(
      currentFacts as Partial<UserProfileFacts>,
      schemes
    );
    const next = selectNextQuestions(evals, schemes, questions, {
      max: 1,
      asked,
    })[0];
    if (!next) {
      break;
    }

    asked.push(next.fact);
    const hasOracleValue =
      Object.prototype.hasOwnProperty.call(persona.facts, next.fact) &&
      persona.facts[next.fact] !== undefined;
    const oracleValue = hasOracleValue ? persona.facts[next.fact] : undefined;

    if (hasOracleValue) {
      currentFacts[next.fact] = oracleValue;
      askedCount += 1;
    }

    const localized = formatQuestionForDisplay(next, schemes, {
      language: persona.language,
      caregiverMode: persona.caregiverMode,
    });

    steps.push({
      step: loop + 1,
      fact: next.fact,
      prompt: localized.prompt,
      score: next.score,
      blockedSchemes: next.blockedSchemes,
      oracleValue,
      answered: hasOracleValue,
    });

    if (!hasOracleValue) {
      // Stop once the simulator hits a fact outside the persona oracle
      // rather than spinning through irrelevant remaining unknowns.
      break;
    }
  }

  return { steps, askedCount };
}

function getTransitivePrereqs(
  docId: string,
  docs: Readonly<DocumentsMap>
): Set<string> {
  const visited = new Set<string>();
  const stack = [...(docs[docId]?.prerequisites ?? [])];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const next of docs[cur]?.prerequisites ?? []) {
      if (!visited.has(next)) stack.push(next);
    }
  }
  return visited;
}

/**
 * Verifies every Step-0 step precedes all unrelated non-Step-0 steps
 * (allowing only its genuine DAG prerequisites, e.g. Aadhaar before
 * Aadhaar-Bank Seeding, or Medical Assessment before UDID Card).
 */
function checkStepZeroOrdering(
  plan: ActionPlan,
  docs: Readonly<DocumentsMap>
): boolean {
  for (let i = 0; i < plan.steps.length; i += 1) {
    const step = plan.steps[i]!;
    if (!step.isStepZero) continue;
    const prereqs = getTransitivePrereqs(step.docId, docs);
    for (let j = 0; j < i; j += 1) {
      const earlier = plan.steps[j]!;
      if (!earlier.isStepZero && !prereqs.has(earlier.docId)) {
        return false;
      }
    }
  }
  return true;
}

function evaluatePersonaAssertions(
  persona: Persona,
  bundle: FactBundleResult,
  schemes: readonly SchemeRuleDocument[],
  docs: Readonly<DocumentsMap>,
  questions: Readonly<QuestionsMap>
): {
  assertions: Assertion[];
  verdictAssertions: PersonaAssertionResult[];
  missingCitations: string[];
  citationCoverage: ReturnType<typeof collectCitations>;
  simulation: { steps: SimulationStep[]; askedCount: number };
  deterministicMatch: boolean;
  zeroAiFields: boolean;
} {
  const assertions: Assertion[] = [];
  const verdictAssertions: PersonaAssertionResult[] = [];
  const evalBySlug = new Map(bundle.evaluations.map((e) => [e.slug, e]));

  // 1. Expected verdicts per scheme
  for (const [slug, expected] of Object.entries(persona.expected)) {
    const actual = evalBySlug.get(slug)?.verdict ?? "MISSING";
    const pass = actual === expected;
    verdictAssertions.push({ slug, expected, actual, passed: pass });
    assertions.push({
      id: `verdict:${slug}`,
      label: `Verdict for ${slug}`,
      pass,
      expected,
      actual,
    });
  }

  // 2. Required clause citations (mustCite)
  const citedIds = new Set<string>();
  for (const ev of bundle.evaluations) {
    for (const item of ev.passed) citedIds.add(item.predicate.id);
    for (const item of ev.failed.hardExclusions) citedIds.add(item.predicate.id);
    for (const item of ev.failed.fixableGaps) citedIds.add(item.predicate.id);
  }
  const missingCitations: string[] = [];
  for (const mustCiteId of persona.mustCite) {
    const pass = citedIds.has(mustCiteId);
    if (!pass) {
      missingCitations.push(mustCiteId);
    }
    assertions.push({
      id: `cite:${mustCiteId}`,
      label: `Cites clause ${mustCiteId}`,
      pass,
      expected: mustCiteId,
      actual: pass ? mustCiteId : "MISSING",
    });
  }

  // 3. Citation coverage across all evaluated passed/failed predicates === 100%
  const citationCoverage = collectCitations(bundle.evaluations);
  assertions.push({
    id: "citations:coverage",
    label: "100% citation coverage (sourceUrl + verifiedDate)",
    pass: citationCoverage.cited === citationCoverage.total,
    expected: `${citationCoverage.total}/${citationCoverage.total} (100%)`,
    actual: `${citationCoverage.cited}/${citationCoverage.total} (${citationCoverage.pct}%)`,
  });

  // 4. Plan Step-0 ordering for every eligible scheme
  for (const plan of Object.values(bundle.actionPlans)) {
    const ordered = checkStepZeroOrdering(plan, docs);
    assertions.push({
      id: `plan:step0:${plan.slug}`,
      label: `Step-0 documents precede unrelated non-Step-0 docs (${plan.slug})`,
      pass: ordered,
      expected: "Step-0 first",
      actual: ordered ? "Step-0 first" : "Out of order",
    });
  }

  // 5. Persona-specific contract assertions from Shift 09 spec
  if (persona.id === "ramesh") {
    const igndpsPlan = bundle.actionPlans["igndps-disability-pension"];
    const hasStepZeroUdid = Boolean(
      igndpsPlan?.steps.some((s) => s.isStepZero && s.docId.includes("udid"))
    );
    assertions.push({
      id: "contract:ramesh:udid_step0",
      label: "IGNDPS plan lists UDID Card as Step 0",
      pass: hasStepZeroUdid,
      expected: true,
      actual: hasStepZeroUdid,
    });
  }

  if (persona.id === "meena") {
    const igndpsPivot = bundle.pivots.permanent.find(
      (p) => p.from === "igndps-disability-pension"
    );
    assertions.push({
      id: "contract:meena:igndps_pivot",
      label: "IGNDPS hard exclusion produces pivot alternative",
      pass: Boolean(igndpsPivot && igndpsPivot.alternatives.length > 0),
      expected: "pivot with >= 1 alternative",
      actual: igndpsPivot ? igndpsPivot.alternatives.map((a) => a.slug) : "none",
    });

    const pmsAtRisk =
      bundle.actionPlans["post-matric-pwd-scholarship"]?.deadline?.atRisk ??
      false;
    assertions.push({
      id: "contract:meena:deadline_at_risk",
      label: "Post-Matric Scholarship flags deadline at risk",
      pass: pmsAtRisk,
      expected: true,
      actual: pmsAtRisk,
    });
  }

  if (persona.id === "sunita") {
    const mlbPivot = bundle.pivots.permanent.find(
      (p) => p.from === "majhi-ladki-bahin"
    );
    assertions.push({
      id: "contract:sunita:mlb_4wheeler_block",
      label: "Majhi Ladki Bahin blocked as permanent 4-wheeler exclusion",
      pass: mlbPivot?.reason.predicate.id === "MLB-EXCL-4WHEELER",
      expected: "MLB-EXCL-4WHEELER",
      actual: mlbPivot?.reason.predicate.id ?? "none",
    });
  }

  if (persona.id === "suresh") {
    const adipPivot = bundle.pivots.permanent.find(
      (p) => p.from === "adip-assistive-devices"
    );
    assertions.push({
      id: "contract:suresh:adip_cooldown_permanent",
      label: "ADIP 36-month cooldown is classified as non-fixable permanent block",
      pass: adipPivot?.reason.predicate.id === "ADIP-EXCL-COOLDOWN",
      expected: "ADIP-EXCL-COOLDOWN",
      actual: adipPivot?.reason.predicate.id ?? "none",
    });
  }

  if (persona.id === "prakash") {
    const pmKisan = evalBySlug.get("pm-kisan");
    const noFalseEligible = pmKisan?.verdict !== "ELIGIBLE";
    assertions.push({
      id: "contract:prakash:pmkisan_no_fp",
      label: "PM-KISAN never returns false-positive ELIGIBLE",
      pass: noFalseEligible,
      expected: "INELIGIBLE",
      actual: pmKisan?.verdict ?? "MISSING",
    });
  }

  // 6. Adaptive question simulation (openingFacts -> oracle)
  const simulation = simulateQuestions(persona, schemes, questions);
  assertions.push({
    id: "questions:max",
    label: `Adaptive question simulation finishes in <= ${persona.maxQuestions} questions`,
    pass: simulation.askedCount <= persona.maxQuestions,
    expected: `<= ${persona.maxQuestions}`,
    actual: simulation.askedCount,
  });

  // 7. Determinism check: running evaluateSchemes twice yields deep equality
  const secondRun = evaluateSchemes(persona.facts, schemes);
  const deterministicMatch =
    JSON.stringify(bundle.evaluations) === JSON.stringify(secondRun);
  assertions.push({
    id: "determinism:deep_equal",
    label: "Repeated evaluation produces byte-identical verdicts",
    pass: deterministicMatch,
    expected: true,
    actual: deterministicMatch,
  });

  // 8. Zero-hallucination guard: no unexpected AI-sourced fields on verdict objects
  const zeroAiFields = bundle.evaluations.every((ev) =>
    Object.keys(ev).every((key) => ALLOWED_EVALUATION_KEYS.has(key))
  );
  assertions.push({
    id: "guard:zero_ai_fields",
    label: "Verdict objects contain only deterministic engine fields",
    pass: zeroAiFields,
    expected: true,
    actual: zeroAiFields,
  });

  return {
    assertions,
    verdictAssertions,
    missingCitations,
    citationCoverage,
    simulation,
    deterministicMatch,
    zeroAiFields,
  };
}

/**
 * Runs the curated 5-persona deterministic QA benchmark suite against a scheme set
 * and aggregates verdict accuracy, citation coverage, question simulation counts,
 * determinism checks, and false-positive counts.
 */
export function runPersonaSuite(
  schemes: readonly SchemeRuleDocument[],
  options: {
    today?: Date;
    personaId?: string;
    personas?: readonly Persona[];
    docs?: Readonly<DocumentsMap>;
    questions?: Readonly<QuestionsMap>;
  } = {}
): PersonaSuiteReport {
  const today = options.today ?? DEFAULT_EVALUATE_DATE;
  const allPersonas = options.personas ?? getValidatedPersonas();
  const personas = options.personaId
    ? allPersonas.filter((p) => p.id === options.personaId)
    : allPersonas;
  const docs = options.docs ?? getValidatedDocuments();
  const questions = options.questions ?? getValidatedQuestions();

  let totalVerdictChecks = 0;
  let passedVerdictChecks = 0;
  let falsePositives = 0;
  let totalCitationChecks = 0;
  let passedCitationChecks = 0;
  let totalCitationsCited = 0;
  let totalCitationsAll = 0;
  let totalUnverifiedCitations = 0;
  let totalQuestionsAsked = 0;
  let assertionsPassed = 0;
  let assertionsTotal = 0;

  const legacyReports: PersonaRunReport[] = [];
  const results: PersonaResult[] = [];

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

    const check = evaluatePersonaAssertions(
      persona,
      bundle,
      schemes,
      docs,
      questions
    );

    for (const v of check.verdictAssertions) {
      totalVerdictChecks += 1;
      if (v.passed) {
        passedVerdictChecks += 1;
      } else if (v.expected === "INELIGIBLE" && v.actual === "ELIGIBLE") {
        falsePositives += 1;
      }
    }

    for (const mustCiteId of persona.mustCite) {
      totalCitationChecks += 1;
      if (!check.missingCitations.includes(mustCiteId)) {
        passedCitationChecks += 1;
      }
    }

    totalCitationsCited += check.citationCoverage.cited;
    totalCitationsAll += check.citationCoverage.total;
    totalUnverifiedCitations += check.citationCoverage.unverified;
    totalQuestionsAsked += check.simulation.askedCount;

    assertionsTotal += check.assertions.length;
    assertionsPassed += check.assertions.filter((a) => a.pass).length;

    const passed = check.assertions.every((a) => a.pass);

    legacyReports.push({
      id: persona.id,
      name: persona.name,
      passed,
      verdictAssertions: check.verdictAssertions,
      missingCitations: check.missingCitations,
      questionCount: bundle.nextQuestions.length,
      maxQuestions: persona.maxQuestions,
      nextQuestionFacts: bundle.nextQuestions.map((q) => q.fact),
      actionPlans: bundle.actionPlans,
      pivots: bundle.pivots,
    });

    results.push({
      personaId: persona.id,
      name: persona.name,
      description: persona.description,
      language: persona.language,
      caregiverMode: persona.caregiverMode,
      openingMessage: persona.openingMessage,
      facts: persona.facts,
      expected: persona.expected,
      assertions: check.assertions,
      passed,
      questionsAsked: check.simulation.askedCount,
      maxQuestions: persona.maxQuestions,
      simulationTrace: check.simulation.steps,
      citationCoverage: {
        cited: check.citationCoverage.cited,
        total: check.citationCoverage.total,
        unverified: check.citationCoverage.unverified,
        pct: check.citationCoverage.pct,
      },
      citations: check.citationCoverage.details,
      evaluations: bundle.evaluations,
      plans: Object.values(bundle.actionPlans),
      pivots: bundle.pivots,
      trace: {
        deterministicMatch: check.deterministicMatch,
        zeroAiFields: check.zeroAiFields,
        eligibleCount: bundle.summary.eligible,
        ineligibleCount: bundle.summary.ineligible,
        insufficientInfoCount: bundle.summary.insufficientInfo,
      },
    });
  }

  const passedPersonas = results.filter((r) => r.passed).length;
  const avgQuestions =
    results.length > 0
      ? Math.round((totalQuestionsAsked / results.length) * 10) / 10
      : 0;
  const citationCoveragePct =
    totalCitationsAll > 0
      ? Math.round((totalCitationsCited / totalCitationsAll) * 1000) / 10
      : 100;
  const generatedAt = today.toISOString();

  return {
    passed: passedPersonas,
    total: results.length,
    assertionsPassed,
    assertionsTotal,
    avgQuestions,
    citationCoveragePct,
    unverifiedCitations: totalUnverifiedCitations,
    generatedAt,
    evaluatedAt: generatedAt,
    schemeCount: schemes.length,
    results,
    metrics: {
      totalPersonas: results.length,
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
      avgQuestions,
      citationCoveragePct,
      unverifiedCitations: totalUnverifiedCitations,
      allPassed: passedPersonas === results.length,
    },
    personas: legacyReports,
  };
}

/**
 * Shift 09 async entrypoint for API routes, CLI scripts, and Vitest fixtures.
 */
export async function runEvaluation(opts?: {
  schemes?: SchemeRuleDocument[];
  today?: Date;
  personaId?: string;
  personas?: readonly Persona[];
  docs?: Readonly<DocumentsMap>;
  questions?: Readonly<QuestionsMap>;
}): Promise<EvaluateReport> {
  if (!opts?.schemes) {
    throw new Error("runEvaluation requires schemes to be supplied.");
  }
  const report = runPersonaSuite(opts.schemes, {
    today: opts.today ?? DEFAULT_EVALUATE_DATE,
    personaId: opts.personaId,
    personas: opts.personas,
    docs: opts.docs,
    questions: opts.questions,
  });
  return {
    passed: report.passed,
    total: report.total,
    assertionsPassed: report.assertionsPassed,
    assertionsTotal: report.assertionsTotal,
    avgQuestions: report.avgQuestions,
    citationCoveragePct: report.citationCoveragePct,
    unverifiedCitations: report.unverifiedCitations,
    generatedAt: report.generatedAt,
    schemeCount: report.schemeCount,
    results: report.results,
  };
}
