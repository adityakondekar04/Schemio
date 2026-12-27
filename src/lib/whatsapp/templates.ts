export type AlertLanguage = "en" | "hi" | "mr";

export const MAX_WHATSAPP_CHARS = 1000;

const STOP_KEYWORDS_ASCII = new Set(["STOP", "UNSUBSCRIBE", "CANCEL", "END", "QUIT"]);
const STOP_KEYWORDS_DEVANAGARI = new Set(["बंद", "थांबवा", "रद्द"]);

export function normalizeAlertLanguage(raw: string | null | undefined): AlertLanguage {
  const v = raw?.trim().toLowerCase();
  if (v === "hi" || v === "hi-in") return "hi";
  if (v === "mr" || v === "mr-in") return "mr";
  return "en";
}

/**
 * Detects EN/HI/MR opt-out commands from inbound WhatsApp webhook messages.
 */
export function isStopCommand(body: string | null | undefined): boolean {
  if (!body || typeof body !== "string") return false;
  const trimmed = body.trim();
  if (!trimmed) return false;
  if (STOP_KEYWORDS_DEVANAGARI.has(trimmed)) return true;
  return STOP_KEYWORDS_ASCII.has(trimmed.toUpperCase());
}

/**
 * Escapes XML entities for safe TwiML responses.
 */
export function escapeXml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/**
 * Wraps plain-text copy inside a safe TwiML `<Response><Message>` payload.
 */
export function buildTwimlMessage(message: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${escapeXml(message)}</Message></Response>`;
}

function clampMessage(text: string): string {
  const clean = text.replace(/\r\n/g, "\n").trim();
  if (clean.length <= MAX_WHATSAPP_CHARS) return clean;
  return `${clean.slice(0, MAX_WHATSAPP_CHARS - 1).trimEnd()}…`;
}

export interface AlertTemplateInput {
  lang: AlertLanguage;
  schemeName: string;
  benefitSummary: string;
  proofRules: string[];
  mode: "online_only" | "hybrid" | "in_person_required";
  stepZero?: string | null;
  planUrl: string;
  isDemo?: boolean;
  verifiedDate: string;
}

const MODE_LABELS: Record<
  AlertLanguage,
  Record<"online_only" | "hybrid" | "in_person_required", string>
> = {
  en: {
    online_only: "100% Online",
    hybrid: "Online form + 1 office/board visit",
    in_person_required: "Office visit needed",
  },
  hi: {
    online_only: "100% ऑनलाइन",
    hybrid: "ऑनलाइन आवेदन + 1 कार्यालय/बोर्ड यात्रा",
    in_person_required: "कार्यालय यात्रा आवश्यक",
  },
  mr: {
    online_only: "100% ऑनलाइन",
    hybrid: "ऑनलाइन अर्ज + 1 कार्यालय/बोर्ड भेट",
    in_person_required: "कार्यालय भेट आवश्यक",
  },
};

/**
 * Formats a plain-text, citation-backed WhatsApp alert (<= 1000 chars, no markdown).
 */
export function formatAlert(input: AlertTemplateInput): string {
  const {
    lang,
    schemeName,
    benefitSummary,
    proofRules,
    mode,
    stepZero,
    planUrl,
    isDemo = false,
    verifiedDate,
  } = input;

  const demoPrefix = isDemo ? "[DEMO] " : "";
  const proofSlice = proofRules
    .map((r) => r.trim())
    .filter(Boolean)
    .slice(0, 2);
  const modeLabel = MODE_LABELS[lang][mode];
  const verifiedYear = verifiedDate.slice(0, 4) || verifiedDate;

  if (lang === "hi") {
    const proofText =
      proofSlice.length > 0
        ? `पात्रता प्रमाण: ${proofSlice.join("; ")} (सत्यापित ${verifiedYear})`
        : `पात्रता सत्यापित: ${verifiedDate}`;
    const lines = [
      `${demoPrefix}Schemio पर नई पात्र योजना मिली`,
      "",
      `योजना: ${schemeName}`,
      `लाभ: ${benefitSummary}`,
      proofText,
      `प्रक्रिया: ${modeLabel}`,
    ];
    if (stepZero) {
      lines.push(`पहला कदम (Step 0): ${stepZero}`);
    }
    lines.push("", `तैयार चेकलिस्ट: ${planUrl}`, "", "रोकने के लिए कभी भी STOP या बंद भेजें।");
    return clampMessage(lines.join("\n"));
  }

  if (lang === "mr") {
    const proofText =
      proofSlice.length > 0
        ? `पात्रता पुरावा: ${proofSlice.join("; ")} (पडताळणी ${verifiedYear})`
        : `पात्रता पडताळणी: ${verifiedDate}`;
    const lines = [
      `${demoPrefix}Schemio वर नवीन पात्र योजना आढळली`,
      "",
      `योजना: ${schemeName}`,
      `लाभ: ${benefitSummary}`,
      proofText,
      `प्रक्रिया: ${modeLabel}`,
    ];
    if (stepZero) {
      lines.push(`पहिले पाऊल (Step 0): ${stepZero}`);
    }
    lines.push("", `तयार यादी: ${planUrl}`, "", "थांबवण्यासाठी कधीही STOP किंवा थांबवा पाठवा.");
    return clampMessage(lines.join("\n"));
  }

  const proofText =
    proofSlice.length > 0
      ? `Verified match: ${proofSlice.join("; ")} (Verified ${verifiedYear})`
      : `Rules verified: ${verifiedDate}`;
  const lines = [
    `${demoPrefix}New eligible scheme match on Schemio`,
    "",
    `Scheme: ${schemeName}`,
    `Benefit: ${benefitSummary}`,
    proofText,
    `Application: ${modeLabel}`,
  ];
  if (stepZero) {
    lines.push(`Step 0 first: ${stepZero}`);
  }
  lines.push("", `Your checklist: ${planUrl}`, "", "Reply STOP anytime to pause alerts.");
  return clampMessage(lines.join("\n"));
}

export function formatWelcome(lang: AlertLanguage): string {
  if (lang === "hi") {
    return clampMessage(
      "Schemio WhatsApp अलर्ट चालू हो गए हैं। जब कोई नई योजना आपके सत्यापित प्रोफाइल से 100% मेल खाएगी, तभी हम नियम प्रमाण और चेकलिस्ट लिंक भेजेंगे। रोकने के लिए STOP या बंद लिखें।"
    );
  }
  if (lang === "mr") {
    return clampMessage(
      "Schemio WhatsApp अलर्ट सुरू झाले आहेत. जेव्हा एखादी नवीन योजना तुमच्या पडताळलेल्या प्रोफाइलनुसार पात्र ठरेल, तेव्हाच आम्ही पुरावा आणि यादी लिंक पाठवू. थांबवण्यासाठी STOP किंवा थांबवा पाठवा."
    );
  }
  return clampMessage(
    "Schemio WhatsApp alerts are active. You will only receive messages when a newly published scheme deterministically matches your verified profile, with citations and your checklist link. Reply STOP anytime to pause alerts."
  );
}

export function formatOptOutConfirmation(lang: AlertLanguage): string {
  if (lang === "hi") {
    return "आपके Schemio WhatsApp अलर्ट बंद कर दिए गए हैं। आप कभी भी /alerts से दोबारा चालू कर सकते हैं।";
  }
  if (lang === "mr") {
    return "तुमचे Schemio WhatsApp अलर्ट थांबवले आहेत. तुम्ही कधीही /alerts वरून पुन्हा सुरू करू शकता.";
  }
  return "Your Schemio WhatsApp alerts are paused. You can re-enable them anytime from /alerts.";
}

export function formatHelpReply(lang: AlertLanguage): string {
  if (lang === "hi") {
    return "Schemio सहायता: अलर्ट बंद करने के लिए STOP या बंद भेजें।";
  }
  if (lang === "mr") {
    return "Schemio मदत: अलर्ट थांबवण्यासाठी STOP किंवा थांबवा पाठवा.";
  }
  return "Schemio alerts: Reply STOP to pause notifications anytime.";
}
