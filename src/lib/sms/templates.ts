import {
  normalizeAlertLanguage,
  type AlertLanguage,
} from "@/lib/whatsapp/templates";

export interface SmsAlertParams {
  lang: AlertLanguage;
  schemeName: string;
  benefitSummary: string;
  planUrl: string;
  isDemo: boolean;
}

const MAX_BENEFIT_CHARS = 60;

function compact(text: string, maxLen: number): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}

/**
 * Compact welcome SMS optimized to fit within 1–2 GSM-7/UCS-2 segments.
 */
export function formatSmsWelcome(langInput: string): string {
  const lang = normalizeAlertLanguage(langInput);
  if (lang === "hi") {
    return "Schemio: SMS अलर्ट चालू हैं। नई पात्र योजना आने पर हम संदेश भेजेंगे। रोकने के लिए STOP लिखें।";
  }
  if (lang === "mr") {
    return "Schemio: SMS अलर्ट सुरू झाले. नवीन पात्र योजना आल्यास आम्ही कळवू. थांबवण्यासाठी STOP पाठवा.";
  }
  return "Schemio: SMS alerts enabled. We'll notify you when a new scheme matches your verified profile. Reply STOP to pause.";
}

/**
 * Compact scheme-launch SMS with deterministic match confirmation, demo tag
 * when applicable, verified plan link, and opt-out instruction.
 */
export function formatSmsAlert(params: SmsAlertParams): string {
  const lang = normalizeAlertLanguage(params.lang);
  const benefit = compact(params.benefitSummary, MAX_BENEFIT_CHARS);
  const demoPrefix = params.isDemo ? "[DEMO] " : "";

  if (lang === "hi") {
    return `${demoPrefix}Schemio पात्र योजना: ${params.schemeName} (${benefit}). सूची: ${params.planUrl} | रोकें: STOP`;
  }
  if (lang === "mr") {
    return `${demoPrefix}Schemio पात्र योजना: ${params.schemeName} (${benefit}). यादी: ${params.planUrl} | थांबवा: STOP`;
  }
  return `${demoPrefix}Schemio Eligible: ${params.schemeName} — ${benefit}. Checklist: ${params.planUrl} Reply STOP to opt out.`;
}

export function formatSmsOptOutConfirmation(langInput: string): string {
  const lang = normalizeAlertLanguage(langInput);
  if (lang === "hi") {
    return "Schemio: आपके SMS अलर्ट रोक दिए गए हैं।";
  }
  if (lang === "mr") {
    return "Schemio: तुमचे SMS अलर्ट थांबवले आहेत.";
  }
  return "Schemio: SMS alerts paused. You won't receive further SMS updates.";
}

export function formatSmsHelpReply(langInput: string): string {
  const lang = normalizeAlertLanguage(langInput);
  if (lang === "hi") {
    return "Schemio अलर्ट रोकने के लिए STOP या बंद लिखें।";
  }
  if (lang === "mr") {
    return "Schemio अलर्ट थांबवण्यासाठी STOP किंवा थांबवा पाठवा.";
  }
  return "Schemio alerts: Reply STOP anytime to pause SMS notifications.";
}
