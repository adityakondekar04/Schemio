import type { FactKey } from "@/lib/types/facts";
import type { QuestionsMap } from "@/lib/types/questions";
import type { SchemeRuleDocument } from "@/lib/types/rules";
import type { NextQuestion, SchemeEvaluation } from "./types";

export const HIGH_FREQUENCY_EXCLUSION_FACTS: ReadonlySet<FactKey> = new Set([
  "owns_four_wheeler",
  "is_income_tax_payer",
  "has_govt_employee_in_family",
]);

export const DISABILITY_ROUTING_FACTS: ReadonlySet<FactKey> = new Set([
  "disability_percentage",
  "has_disability",
]);

export interface SelectNextQuestionsOptions {
  /** Maximum number of follow-up questions to return (defaults to 3). */
  max?: number;
  /** Facts already asked in the current session — never repeated. */
  asked?: readonly FactKey[];
  /** Optional custom logger for missing question bank entries in dev mode. */
  onMissingQuestion?: (fact: FactKey) => void;
}

export type SupportedLanguage = "en" | "hi" | "mr";

export interface LocalizedQuestionDisplay {
  fact: FactKey;
  score: number;
  blockedSchemes: string[];
  prompt: string;
  whyText: string;
  chips: { label: string; value: string | number | boolean }[];
}

function compareAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Adaptive Info-Gain Question Selector.
 *
 * Ranks unknown facts blocking `INSUFFICIENT_INFO` schemes using the multi-factor
 * scoring heuristic from backend.md §7:
 *   score = 3 * (#INSUFFICIENT schemes blocked)
 *         + 2 (if high-frequency exclusion fact)
 *         + 2 (if disability routing fact: disability_percentage | has_disability)
 *         + 1 (if resolving this single fact unblocks at least one scheme within 1 fact of ELIGIBLE)
 *
 * Tie-break is strictly deterministic: score DESC, then fact key ASC.
 */
export function selectNextQuestions(
  evals: readonly SchemeEvaluation[],
  schemes: readonly SchemeRuleDocument[],
  questions: Readonly<QuestionsMap>,
  opts: SelectNextQuestionsOptions = {}
): NextQuestion[] {
  const max = opts.max === undefined ? 3 : Math.max(0, Math.floor(opts.max));
  if (max === 0) {
    return [];
  }

  const askedSet = new Set<FactKey>(opts.asked ?? []);
  const knownSlugs = new Set<string>(schemes.map((s) => s.slug));

  const blockedByFact = new Map<FactKey, Set<string>>();
  const unlocksOneAway = new Set<FactKey>();

  for (const evaluation of evals) {
    if (evaluation.verdict !== "INSUFFICIENT_INFO") {
      continue;
    }
    if (knownSlugs.size > 0 && !knownSlugs.has(evaluation.slug)) {
      continue;
    }

    const distinctUnknownFacts = new Set<FactKey>();
    for (const unknownPred of evaluation.unknown) {
      distinctUnknownFacts.add(unknownPred.predicate.fact);
    }

    const isOneFactAway =
      distinctUnknownFacts.size === 1 &&
      evaluation.failed.hardExclusions.length === 0 &&
      evaluation.failed.fixableGaps.length === 0;

    for (const fact of distinctUnknownFacts) {
      let schemeSet = blockedByFact.get(fact);
      if (!schemeSet) {
        schemeSet = new Set<string>();
        blockedByFact.set(fact, schemeSet);
      }
      schemeSet.add(evaluation.slug);

      if (isOneFactAway) {
        unlocksOneAway.add(fact);
      }
    }
  }

  const ranked: NextQuestion[] = [];

  for (const [fact, schemeSet] of blockedByFact.entries()) {
    if (askedSet.has(fact)) {
      continue;
    }

    const question = questions[fact];
    if (!question) {
      if (opts.onMissingQuestion) {
        opts.onMissingQuestion(fact);
      } else if (
        typeof process !== "undefined" &&
        process.env?.NODE_ENV !== "production" &&
        typeof console !== "undefined"
      ) {
        console.warn(
          `[schemio/infoGain] Missing question bank entry for fact "${fact}". Skipping.`
        );
      }
      continue;
    }

    const blockedSchemes = Array.from(schemeSet).sort(compareAscii);

    let score = blockedSchemes.length * 3;
    if (HIGH_FREQUENCY_EXCLUSION_FACTS.has(fact)) {
      score += 2;
    }
    if (DISABILITY_ROUTING_FACTS.has(fact)) {
      score += 2;
    }
    if (unlocksOneAway.has(fact)) {
      score += 1;
    }

    ranked.push({
      fact,
      score,
      blockedSchemes,
      question,
    });
  }

  ranked.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    return compareAscii(a.fact, b.fact);
  });

  return ranked.slice(0, max);
}

/**
 * Formats a selected `NextQuestion` for localized UI/chat display, substituting
 * the `{schemes}` placeholder in `whyTemplate` with localized scheme names and
 * adapting wording when `caregiverMode` is active.
 */
export function formatQuestionForDisplay(
  nextQuestion: NextQuestion,
  schemes: readonly SchemeRuleDocument[],
  options: { language: SupportedLanguage; caregiverMode?: boolean }
): LocalizedQuestionDisplay {
  const { language, caregiverMode = false } = options;
  const schemeMap = new Map(schemes.map((s) => [s.slug, s]));

  const localizedSchemeNames = nextQuestion.blockedSchemes.map((slug) => {
    const scheme = schemeMap.get(slug);
    if (!scheme) return slug;
    if (language === "hi") return scheme.localizedNames.hi;
    if (language === "mr") return scheme.localizedNames.mr;
    return scheme.name;
  });

  const joinedSchemes = localizedSchemeNames.join(", ");
  const prompt = caregiverMode
    ? nextQuestion.question.caregiverPrompt[language]
    : nextQuestion.question.prompt[language];

  const whyText = nextQuestion.question.whyTemplate[language].replace(
    "{schemes}",
    joinedSchemes
  );

  return {
    fact: nextQuestion.fact,
    score: nextQuestion.score,
    blockedSchemes: nextQuestion.blockedSchemes,
    prompt,
    whyText,
    chips: nextQuestion.question.chips.map((chip) => ({
      label: chip.label[language],
      value: chip.value,
    })),
  };
}
