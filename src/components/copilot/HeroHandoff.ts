import type { Lang } from "@/lib/i18n";

export const HERO_HANDOFF_KEY = "schemio-handoff";
const MAX_HANDOFF_AGE_MS = 5 * 60 * 1000;

export type HandoffDetailLevel = "quick" | "deep";

export interface HeroHandoffPayload {
  text: string;
  language: Lang;
  detailLevel: HandoffDetailLevel;
  ts: number;
}

/**
 * Stores a Hero prompt handoff in `sessionStorage` so personal text stays
 * out of URLs, query strings, and browser history.
 */
export function saveHeroHandoff(payload: {
  text: string;
  language: Lang;
  detailLevel?: HandoffDetailLevel;
}): void {
  if (typeof window === "undefined") return;
  const cleanText = payload.text.trim();
  if (!cleanText) return;
  try {
    const entry: HeroHandoffPayload = {
      text: cleanText,
      language: payload.language,
      detailLevel: payload.detailLevel === "deep" ? "deep" : "quick",
      ts: Date.now(),
    };
    window.sessionStorage.setItem(HERO_HANDOFF_KEY, JSON.stringify(entry));
  } catch {
    // Ignore blocked sessionStorage
  }
}

/**
 * Reads and immediately deletes any fresh Hero handoff payload.
 * Returns `null` if missing, malformed, or older than 5 minutes.
 */
export function consumeHeroHandoff(): HeroHandoffPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(HERO_HANDOFF_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(HERO_HANDOFF_KEY);

    const parsed = JSON.parse(raw) as Partial<HeroHandoffPayload>;
    if (
      !parsed ||
      typeof parsed.text !== "string" ||
      !parsed.text.trim() ||
      typeof parsed.ts !== "number"
    ) {
      return null;
    }
    if (Date.now() - parsed.ts > MAX_HANDOFF_AGE_MS) {
      return null;
    }

    const language: Lang =
      parsed.language === "hi" || parsed.language === "mr"
        ? parsed.language
        : "en";
    const detailLevel: HandoffDetailLevel =
      parsed.detailLevel === "deep" ? "deep" : "quick";

    return {
      text: parsed.text.trim(),
      language,
      detailLevel,
      ts: parsed.ts,
    };
  } catch {
    return null;
  }
}
