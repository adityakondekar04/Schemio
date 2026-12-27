import type { DocumentAvailability } from "@/lib/chat/workflow";

export interface ExtractedDocumentUpdate {
  docId: string;
  availability: DocumentAvailability;
  evidence: string;
}

export interface DocumentNluResult {
  updates: ExtractedDocumentUpdate[];
  /** Document IDs where the user expressed uncertainty ("I think I have it"). */
  ambiguousDocIds: string[];
  /** True when the user is asking how to obtain a document or why it's needed. */
  askingHowToObtainDocId: string | null;
}

interface DocPatternSpec {
  docId: string;
  patterns: RegExp[];
}

const DOC_PATTERNS: DocPatternSpec[] = [
  {
    docId: "aadhaar_bank_seeding",
    patterns: [
      /\baadhaar[\s-]*(?:bank[\s-]*)?(?:seed(?:ed|ing)?|dbt|link(?:ed)?|npci)\b/i,
      /\bdbt[\s-]*(?:seed(?:ed|ing)?|link(?:ed)?)\b/i,
      /\bnpci\b/i,
      /आधार[\s-]*(?:बैंक|बँक)[\s-]*(?:लिंक|सीड)/i,
    ],
  },
  {
    docId: "aadhaar_card",
    patterns: [
      /\baadhaa?r(?:\s*card)?\b/i,
      /\buidai\b/i,
      /आधार(?:\s*कार्ड)?/i,
    ],
  },
  {
    docId: "udid_card",
    patterns: [
      /\budid(?:\s*card)?\b/i,
      /\bunique\s+disability\s+id\b/i,
      /यूडीआईडी|युडीआयडी|स्वावलंबन\s*कार्ड/i,
    ],
  },
  {
    docId: "disability_certificate",
    patterns: [
      /\bdisability\s+cert(?:ificate)?\b/i,
      /दिव्यांग\s*प्रमाणपत्र|अपंगत्व\s*(?:प्रमाणपत्र|दाखला)/i,
    ],
  },
  {
    docId: "disability_assessment",
    patterns: [
      /\b(?:medical\s+board|disability\s+assessment)\b/i,
      /मेडिकल\s*बोर्ड/i,
    ],
  },
  {
    docId: "income_certificate",
    patterns: [
      /\bincome\s+cert(?:ificate)?\b/i,
      /\bincome\s+proof\b/i,
      /आय\s*प्रमाणपत्र|उत्पन्नाचा\s*दाखला/i,
    ],
  },
  {
    docId: "caste_certificate",
    patterns: [
      /\bcaste\s+cert(?:ificate)?\b/i,
      /\bcategory\s+cert(?:ificate)?\b/i,
      /जाति\s*प्रमाणपत्र|जातीचा\s*दाखला/i,
    ],
  },
  {
    docId: "domicile_certificate",
    patterns: [
      /\bdomicile(?:\s*cert(?:ificate)?)?\b/i,
      /\bresidence\s+cert(?:ificate)?\b/i,
      /निवास\s*प्रमाणपत्र|अधिवास\s*दाखला/i,
    ],
  },
  {
    docId: "ration_card",
    patterns: [
      /\bration\s*card\b/i,
      /\bbpl\s*card\b/i,
      /राशन\s*कार्ड|रेशन\s*कार्ड/i,
    ],
  },
  {
    docId: "bank_passbook",
    patterns: [
      /\bbank\s*passbook\b/i,
      /\bpassbook\b/i,
      /\bbank\s*account\s*(?:details|statement|book)\b/i,
      /बैंक\s*पासबुक|बँक\s*पासबुक|पासबुक/i,
    ],
  },
  {
    docId: "land_record_7_12",
    patterns: [
      /\b7\s*\/\s*12\b/i,
      /\bsatbara\b/i,
      /\bland\s*(?:record|extract|papers?|document)\b/i,
      /सातबारा|खतौनी/i,
    ],
  },
  {
    docId: "bonafide_certificate",
    patterns: [
      /\bbonafide(?:\s*cert(?:ificate)?)?\b/i,
      /\benrollment\s*cert(?:ificate)?\b/i,
      /बोनाफाईड/i,
    ],
  },
  {
    docId: "business_proposal",
    patterns: [
      /\bbusiness\s*proposal\b/i,
      /\bproject\s*report\b/i,
      /व्यवसाय\s*प्रकल्प/i,
    ],
  },
];

const UNCERTAINTY_RE =
  /\b(i\s+think|maybe|not\s+sure|might\s+have|probably|unsure|need\s+to\s+check|check\s+later|shayad|pata\s+nahi|khatri\s+nahi)\b|शायद|पता\s*नहीं|खात्री\s*नाही|असावं|वाटतं/i;

const NEGATIVE_CLAUSE_RE =
  /\b(don'?t\s+have|do\s+not\s+have|haven'?t\s+got|no\s+|without\s+|missing\s+|not\s+available|don'?t\s+own|nahi\s+hai|nahi\s+aahe)\b|नहीं\s*है|नाहीये|नाही/i;

const POSITIVE_CLAUSE_RE =
  /\b(i\s+have|have\s+my|have\s+an?|have\s+the|got\s+my|available|ready|already\s+have|yes\b|hai\s+mere\s+paas|aahe)\b|मेरे\s*पास\s*है|माझ्याकडे\s*आहे|आहे\b|हाँ|होय/i;

const SHORT_YES_RE =
  /^\s*(?:(?:yes|yeah|yep|yup|sure|haa?n|ji|ho|hoy|हाँ|हां|जी|हो|होय)(?:[\s,!.]+(?:i\s+do|i\s+have(?:\s+(?:it|one|that))?|available|got\s+it|already\s+have(?:\s+(?:it|one))?))?|(?:i\s+do|i\s+have(?:\s+(?:it|one|that))?|available|got\s+it|already\s+have(?:\s+(?:it|one))?))[\s.!?,]*$/i;

const SHORT_NO_RE =
  /^\s*(?:(?:no|nope|nah|nahi|naahi|नहीं|नाही)(?:[\s,!.]+(?:i\s+don'?t(?:\s+have(?:\s+(?:it|one|that))?)?|i\s+do\s+not\s+have(?:\s+(?:it|one|that))?|not\s+yet|missing|not\s+available))?|(?:i\s+don'?t(?:\s+have(?:\s+(?:it|one|that))?)?|i\s+do\s+not\s+have(?:\s+(?:it|one|that))?|not\s+yet|missing|not\s+available))[\s.!?,]*$/i;

const HOW_TO_OBTAIN_RE =
  /\b(how\s+(?:do\s+i|to)\s+(?:get|obtain|apply\s+for|make)|where\s+(?:do\s+i|to)\s+get|why\s+(?:is|do\s+i\s+need)|kaise\s+(?:banaye|milega|banvaye)|kase\s+kadhave)\b|कैसे\s*(?:बनवाएँ|बनाएँ|मिलेगा)|कसे\s*(?:काढावे|मिळेल)|का\s*लागते/i;

function findMentionedDocs(text: string): Array<{ docId: string; match: string }> {
  const found: Array<{ docId: string; match: string }> = [];
  const seen = new Set<string>();
  for (const spec of DOC_PATTERNS) {
    for (const pattern of spec.patterns) {
      const m = pattern.exec(text);
      if (m && !seen.has(spec.docId)) {
        // Avoid double-matching aadhaar_card if only "aadhaar bank seeding" was mentioned
        if (
          spec.docId === "aadhaar_card" &&
          seen.has("aadhaar_bank_seeding") &&
          !/\baadhaa?r\s+card\b/i.test(text)
        ) {
          continue;
        }
        seen.add(spec.docId);
        found.push({ docId: spec.docId, match: m[0] });
        break;
      }
    }
  }
  return found;
}

/**
 * Splits a multi-document sentence on contrastive / clause boundaries
 * (e.g., "I have Aadhaar, PAN and bank passbook, but I don't have an income certificate")
 * so positive and negative clauses are classified accurately without leaking polarity.
 */
function splitPolarityClauses(message: string): string[] {
  return message
    .split(
      /\s*(?:,\s*(?:but|however|though|except|although)\b|\b(?:but|however|though|except|although)\b|[.;\n]|पर|लेकिन|पण)\s*/i
    )
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Extracts single-document confirmations, multi-document batch statuses,
 * ambiguous ("I think I have it") answers, and "how to obtain" queries.
 *
 * Works deterministically in English, Hindi, Marathi, and Hinglish so voice
 * and text document collection stay responsive and rock-solid with or without
 * an external LLM.
 */
export function extractDocumentIntents(input: {
  message: string;
  activeQuestionDocId?: string | null;
  pendingClarificationDocId?: string | null;
}): DocumentNluResult {
  const raw = input.message.trim();
  if (!raw) {
    return { updates: [], ambiguousDocIds: [], askingHowToObtainDocId: null };
  }

  const contextDocId =
    input.pendingClarificationDocId ?? input.activeQuestionDocId ?? null;

  const mentionedOverall = findMentionedDocs(raw);

  // Check if the user is asking how to obtain / why a document is required
  const askingHowToObtainDocId = HOW_TO_OBTAIN_RE.test(raw)
    ? mentionedOverall[0]?.docId ?? contextDocId
    : null;

  const updates: ExtractedDocumentUpdate[] = [];
  const ambiguousSet = new Set<string>();
  const updatedIds = new Set<string>();

  // Pattern 1 & 4: Short contextual reply to the document the AI just asked about
  if (mentionedOverall.length === 0 && contextDocId) {
    if (UNCERTAINTY_RE.test(raw)) {
      ambiguousSet.add(contextDocId);
      return {
        updates: [],
        ambiguousDocIds: Array.from(ambiguousSet),
        askingHowToObtainDocId,
      };
    }
    if (SHORT_YES_RE.test(raw)) {
      return {
        updates: [
          { docId: contextDocId, availability: "available", evidence: raw },
        ],
        ambiguousDocIds: [],
        askingHowToObtainDocId,
      };
    }
    if (SHORT_NO_RE.test(raw)) {
      return {
        updates: [
          { docId: contextDocId, availability: "missing", evidence: raw },
        ],
        ambiguousDocIds: [],
        askingHowToObtainDocId,
      };
    }
    // Check explicit clarification choices: "mark as available" vs "confirm later"
    if (/\b(confirm\s+later|check\s+later|leave\s+pending|skip)\b/i.test(raw)) {
      return {
        updates: [
          { docId: contextDocId, availability: "unknown", evidence: raw },
        ],
        ambiguousDocIds: [],
        askingHowToObtainDocId,
      };
    }
    if (/\b(mark\s+(?:it\s+)?(?:as\s+)?available|i\s+have\s+it)\b/i.test(raw)) {
      return {
        updates: [
          { docId: contextDocId, availability: "available", evidence: raw },
        ],
        ambiguousDocIds: [],
        askingHowToObtainDocId,
      };
    }
  }

  // Pattern 2: Clause-level multi-document extraction
  const clauses = splitPolarityClauses(raw);
  for (const clause of clauses) {
    const clauseDocs = findMentionedDocs(clause);
    if (clauseDocs.length === 0) continue;

    // Skip classifying polarity if the clause is strictly a question ("how do I get income certificate?")
    if (HOW_TO_OBTAIN_RE.test(clause) && !NEGATIVE_CLAUSE_RE.test(clause)) {
      continue;
    }

    const isUncertain = UNCERTAINTY_RE.test(clause);
    const isNegative = NEGATIVE_CLAUSE_RE.test(clause);
    const isPositive = POSITIVE_CLAUSE_RE.test(clause);

    for (const item of clauseDocs) {
      if (isUncertain) {
        ambiguousSet.add(item.docId);
        continue;
      }
      if (isNegative) {
        if (!updatedIds.has(item.docId)) {
          updatedIds.add(item.docId);
          updates.push({
            docId: item.docId,
            availability: "missing",
            evidence: clause,
          });
        }
      } else if (isPositive) {
        if (!updatedIds.has(item.docId)) {
          updatedIds.add(item.docId);
          updates.push({
            docId: item.docId,
            availability: "available",
            evidence: clause,
          });
        }
      }
    }
  }

  return {
    updates,
    ambiguousDocIds: Array.from(ambiguousSet),
    askingHowToObtainDocId,
  };
}
