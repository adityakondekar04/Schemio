import {
  normalizeDevanagariDigits,
  type RawFactExtraction,
} from "./extraction-schema";

const INDIC_NUMBER_WORDS: readonly [RegExp, number][] = [
  [/अस्सी|ऐंशी|eighty/i, 80],
  [/सत्तर|seventy/i, 70],
  [/साठ|sixty/i, 60],
  [/पचास|पन्नास|fifty/i, 50],
  [/चालीस|चाळीस|forty/i, 40],
  [/तीस|thirty/i, 30],
  [/बीस|वीस|twenty/i, 20],
  [/नब्बे|नव्वद|ninety/i, 90],
  [/सौ|शंभर|hundred/i, 100],
];

const MAHARASHTRA_LOCATIONS_RE =
  /(maharashtra|महाराष्ट्रात|महाराष्ट्रातील|महाराष्ट्र|pune|mumbai|nagpur|nashik|thane|aurangabad|kolhapur|solapur|satara|sangli|पुणे|मुंबई|नागपूर)/i;

const OTHER_STATES: readonly [RegExp, string][] = [
  [/\b(karnataka|bengaluru|bangalore|कर्नाटक)\b/i, "Karnataka"],
  [/\b(gujarat|ahmedabad|surat|गुजरात)\b/i, "Gujarat"],
  [/\b(delhi|नई दिल्ली|दिल्ली)\b/i, "Delhi"],
  [/\b(uttar\s*pradesh|lucknow|उत्तर प्रदेश)\b/i, "Uttar Pradesh"],
  [/\b(tamil\s*nadu|chennai|तमिलनाडु)\b/i, "Tamil Nadu"],
  [/\b(rajasthan|jaipur|राजस्थान)\b/i, "Rajasthan"],
  [/\b(madhya\s*pradesh|bhopal|मध्य प्रदेश)\b/i, "Madhya Pradesh"],
  [/\b(kerala|kochi|केरल)\b/i, "Kerala"],
  [/\b(west\s*bengal|kolkata|पश्चिम बंगाल)\b/i, "West Bengal"],
];

/**
 * Deterministic multilingual heuristic extractor (EN / HI / MR / Hinglish)
 * used automatically when `QWEN_API_KEY` is unset so the full Co-Pilot
 * pipeline works out-of-the-box without external LLM keys.
 *
 * Every extracted fact carries an exact matched substring in `evidence` so it
 * passes `sanitizeExtraction()`'s anti-hallucination guard.
 */
export function runMockExtractor(userMessage: string): RawFactExtraction {
  const normalized = normalizeDevanagariDigits(userMessage);
  const facts: Record<string, unknown> = {};
  const evidence: Record<string, string> = {};
  const confidence: Record<string, number> = {};

  const record = (
    key: string,
    value: unknown,
    quote: string,
    conf = 0.85
  ) => {
    facts[key] = value;
    evidence[key] = quote;
    confidence[key] = conf;
  };

  // 1. Age (supports EN, HI, MR, and captures invalid values like "age 400" so sanitizer drops them)
  const agePatterns = [
    /(\d{1,4})\s*(?:years?\s*old|yrs?\s*old|years?|yrs?|साल|वर्ष(?:ांची|ांचा|ांचे)?)/i,
    /(?:age|उम्र|वय)\s*(?:is|है|आहे|:)?\s*(\d{1,4})/i,
  ];
  for (const re of agePatterns) {
    const m = re.exec(normalized);
    if (m && m[1]) {
      record("age", Number.parseInt(m[1], 10), m[0], 0.9);
      break;
    }
  }
  if (facts.age === undefined) {
    const wordAgeRe =
      /(अस्सी|ऐंशी|सत्तर|साठ|पचास|पन्नास|चालीस|चाळीस|तीस|बीस|वीस)\s*(?:साल|वर्ष)/i;
    const m = wordAgeRe.exec(normalized);
    if (m && m[1]) {
      const matched = INDIC_NUMBER_WORDS.find(([r]) => r.test(m[1]!));
      if (matched) {
        record("age", matched[1], m[0], 0.85);
      }
    }
  }

  // 2. Disability percentage & status
  const pctNumMatch =
    /(\d{1,3})\s*(?:%|percent|प्रतिशत|टक्के)\s*(?:[a-z\s]{0,20})?(?:disabilit|विकलांग|दिव्यांग|अपंग|locomotor|visual|hearing|intellectual|multiple)?/i.exec(
      normalized
    );
  const hasDisabilityContext =
    /(disabilit|disabled|pwd|divyang|विकलांग|दिव्यांग|अपंग|locomotor|visual|hearing|blind|deaf|wheelchair)/i.exec(
      normalized
    );

  if (pctNumMatch && pctNumMatch[1] && hasDisabilityContext) {
    const pct = Number.parseInt(pctNumMatch[1], 10);
    record("disability_percentage", pct, pctNumMatch[0].trim(), 0.92);
    record("has_disability", pct > 0, hasDisabilityContext[0], 0.92);
  } else {
    const wordPctRe =
      /(अस्सी|ऐंशी|सत्तर|साठ|पचास|पन्नास|चालीस|चाळीस|तीस|बीस|वीस|नब्बे|नव्वद|eighty|seventy|sixty|fifty|forty)\s*(?:%|percent|प्रतिशत|टक्के)/i;
    const wm = wordPctRe.exec(normalized);
    if (wm && wm[1]) {
      const matched = INDIC_NUMBER_WORDS.find(([r]) => r.test(wm[1]!));
      if (matched) {
        record("disability_percentage", matched[1], wm[0], 0.88);
        record(
          "has_disability",
          matched[1] > 0,
          hasDisabilityContext ? hasDisabilityContext[0] : wm[0],
          0.88
        );
      }
    } else if (hasDisabilityContext) {
      const noDisability =
        /(no\s+disability|not\s+disabled|दिव्यांगता\s*नहीं|अपंगत्व\s*नाही)/i.exec(
          normalized
        );
      if (noDisability) {
        record("has_disability", false, noDisability[0], 0.9);
      } else {
        record("has_disability", true, hasDisabilityContext[0], 0.85);
      }
    }
  }

  // 3. Disability type
  const disabilityTypes: readonly [RegExp, string][] = [
    [/(locomotor|orthop|walking|wheelchair|अस्थि)/i, "locomotor"],
    [/(visual|blind|sight|दृष्टि|अंध)/i, "visual"],
    [/(hearing|deaf|श्रवण|बधिर)/i, "hearing"],
    [/(intellectual|mental|बौद्धिक)/i, "intellectual"],
    [/(multiple\s+disabilit|बहुविकलांग)/i, "multiple"],
  ];
  for (const [re, dtype] of disabilityTypes) {
    const m = re.exec(normalized);
    if (m) {
      record("disability_type", dtype, m[0], 0.88);
      break;
    }
  }

  // 4. Annual family income (lakh / hazar / thousand / ₹ numeric)
  const lakhMatch =
    /(\d+(?:\.\d+)?)\s*(?:lakh|lac|लाख)/i.exec(normalized);
  const hazarMatch =
    /(\d+(?:\.\d+)?)\s*(?:hazar|hazaar|thousand|k\b|हज़ार|हजार)/i.exec(
      normalized
    );
  const rupeeMatch =
    /(?:₹|rs\.?|inr|income|उत्पन्न|आय)\s*(?:is|of|है|आहे|:)?\s*₹?\s*(\d[\d,]{3,8})/i.exec(
      normalized
    );

  if (lakhMatch && lakhMatch[1]) {
    const amount = Math.round(Number.parseFloat(lakhMatch[1]) * 100_000);
    record("annual_family_income_inr", amount, lakhMatch[0], 0.9);
  } else if (hazarMatch && hazarMatch[1]) {
    const amount = Math.round(Number.parseFloat(hazarMatch[1]) * 1_000);
    record("annual_family_income_inr", amount, hazarMatch[0], 0.9);
  } else if (rupeeMatch && rupeeMatch[1]) {
    const amount = Number.parseInt(rupeeMatch[1].replace(/,/g, ""), 10);
    if (Number.isFinite(amount)) {
      record("annual_family_income_inr", amount, rupeeMatch[0], 0.85);
    }
  }

  // 5. BPL status
  const bplMatch = /(bpl|below\s+poverty\s+line|बीपीएल)/i.exec(normalized);
  if (bplMatch) {
    const nonBpl = /(not\s+bpl|non[- ]?bpl|bpl\s+नहीं)/i.exec(normalized);
    record("is_bpl", !nonBpl, nonBpl ? nonBpl[0] : bplMatch[0], 0.88);
  }

  // 6. State (including major Maharashtra cities like Pune, Mumbai, Nagpur)
  const mhMatch = MAHARASHTRA_LOCATIONS_RE.exec(normalized);
  if (mhMatch) {
    record("state", "Maharashtra", mhMatch[0], 0.95);
  } else {
    for (const [re, stateName] of OTHER_STATES) {
      const m = re.exec(normalized);
      if (m) {
        record("state", stateName, m[0], 0.9);
        break;
      }
    }
  }

  // 7. Occupation
  const occupations: readonly [RegExp, string][] = [
    [/(student|विद्यार्थिनी|विद्यार्थी|छात्र|छात्रा)/i, "student"],
    [/(farmer|kisan|किसान|शेतकरी)/i, "farmer"],
    [/(homemaker|housewife|गृहिणी)/i, "homemaker"],
    [/(self[- ]?employed|स्वयंरोजगार|business|shop)/i, "self_employed"],
    [/(unemployed|बेरोजगार|no\s+job)/i, "unemployed"],
    [/(govt\s+employee|government\s+employee|सरकारी\s+नौकरी)/i, "salaried_govt"],
    [/(retired|सेवानिवृत्त)/i, "retired"],
  ];
  for (const [re, occ] of occupations) {
    const m = re.exec(normalized);
    if (m) {
      record("occupation", occ, m[0], 0.9);
      break;
    }
  }

  // 8. Agricultural land
  const landMatch =
    /(agricultural\s+land|farm\s*land|खेती\s*की\s*ज़मीन|शेती\s*आहे)/i.exec(
      normalized
    );
  if (landMatch) {
    record("owns_agricultural_land", true, landMatch[0], 0.88);
  }

  // 9. Gender (including Marathi feminine verb "राहते", caregiver relatives like पिताजी/माँ/mother/father, widow)
  const femaleMatch =
    /(\bfemale\b|\bwoman\b|\bwidow\b|\bmother\b|\bsister\b|\bwife\b|गृहिणी|विद्यार्थिनी|महिला|माँ|आई|राहते)/i.exec(
      normalized
    );
  const maleMatch =
    /(\bmale\b|\bman\b|\bfather\b|\bbrother\b|\bhusband\b|पिताजी|वडील|राहतो)/i.exec(
      normalized
    );
  if (femaleMatch) {
    record("gender", "female", femaleMatch[0], 0.88);
  } else if (maleMatch) {
    record("gender", "male", maleMatch[0], 0.88);
  }

  // 10. Exclusions (four-wheeler, income tax payer, govt employee in family)
  const noFourWheeler =
    /(?:no\s+(?:4|four)[- ]?wheeler|don'?t\s+own\s+a\s+car|(?:4|four)[- ]?wheeler\s*(?:nahi|nahin|नहीं|नाही)|car\s*(?:nahi|nahin|नहीं|नाही))/i.exec(
      normalized
    );
  const hasFourWheeler =
    /(?:own(?:s)?\s+(?:a\s+)?(?:4|four)[- ]?wheeler|own(?:s)?\s+(?:a\s+)?car|एक\s+कार\s+है|(?:4|four)[- ]?wheeler\s+hai)/i.exec(
      normalized
    );
  if (noFourWheeler) {
    record("owns_four_wheeler", false, noFourWheeler[0], 0.9);
  } else if (hasFourWheeler) {
    record("owns_four_wheeler", true, hasFourWheeler[0], 0.88);
  }

  const noTax =
    /(?:not\s+(?:an?\s+)?income\s*tax\s*payer|don'?t\s+pay\s+(?:income\s*)?tax|tax\s*(?:nahi|नहीं|नाही))/i.exec(
      normalized
    );
  const paysTax =
    /(?:pay(?:s)?\s+income\s*tax|income\s*tax\s*payer)/i.exec(normalized);
  if (noTax) {
    record("is_income_tax_payer", false, noTax[0], 0.88);
  } else if (paysTax) {
    record("is_income_tax_payer", true, paysTax[0], 0.85);
  }

  const noGovtEmp =
    /(?:no\s+gov(?:t|ernment)\s+employee|sarkari\s+naukri\s+nahi)/i.exec(
      normalized
    );
  const hasGovtEmp =
    /(?:gov(?:t|ernment)\s+employee\s+in\s+family|son\s+is\s+a\s+(?:regular\s+)?gov(?:t|ernment)\s+employee)/i.exec(
      normalized
    );
  if (noGovtEmp) {
    record("has_govt_employee_in_family", false, noGovtEmp[0], 0.88);
  } else if (hasGovtEmp) {
    record("has_govt_employee_in_family", true, hasGovtEmp[0], 0.88);
  }

  // 11. Document readiness (UDID / Aadhaar)
  const noUdid =
    /(?:don'?t\s+have\s+(?:a\s+)?udid|no\s+udid|udid\s*(?:nahi|नहीं|नाही))/i.exec(
      normalized
    );
  const hasUdid = /(?:have\s+(?:a\s+)?udid|with\s+udid|udid\s+card)/i.exec(
    normalized
  );
  if (noUdid) {
    record("has_udid_card", false, noUdid[0], 0.9);
  } else if (hasUdid) {
    record("has_udid_card", true, hasUdid[0], 0.85);
  }

  return { facts, evidence, confidence };
}
