import { describe, expect, it } from "vitest";
import {
  DICTIONARY,
  formatFactValue,
  getFactLabel,
  getProvenanceLabel,
  langToBcp47,
  t,
  type Lang,
  type TranslationKey,
} from "./i18n";

const LANGS: Lang[] = ["en", "hi", "mr"];

describe("i18n dictionary & helpers", () => {
  it("defines non-empty en, hi, and mr strings for every dictionary key", () => {
    const keys = Object.keys(DICTIONARY) as TranslationKey[];
    expect(keys.length).toBeGreaterThan(40);

    for (const key of keys) {
      for (const lang of LANGS) {
        const value = DICTIONARY[key][lang];
        expect(typeof value, `${key}.${lang} must be string`).toBe("string");
        expect(value.trim().length, `${key}.${lang} must not be empty`).toBeGreaterThan(0);
      }
    }
  });

  it("interpolates variables across all three languages", () => {
    expect(
      t("en", "chat.whyAsking", { schemes: "PM-KISAN, Ladki Bahin" })
    ).toBe("Why I'm asking: PM-KISAN, Ladki Bahin");
    expect(
      t("hi", "schemes.liveSummary", { eligible: 2, needsInfo: 3, ineligible: 1 })
    ).toBe("2 पात्र, 3 जानकारी चाहिए, 1 अपात्र");
    expect(
      t("mr", "pivots.message", {
        from: "IGNDPS",
        clause: "Clause 2.1",
        to: "Sanjay Gandhi Niradhar",
      })
    ).toContain("IGNDPS");
  });

  it("never leaks raw keys when an unknown key is passed at runtime", () => {
    expect(t("hi", "nonexistent.key" as TranslationKey)).toBe("");
    expect(t("mr", "missing.foo" as TranslationKey)).toBe("");
  });

  it("formats fact labels, provenance labels, and values cleanly", () => {
    expect(getFactLabel("en", "annual_family_income_inr")).toBe("Annual income");
    expect(getFactLabel("hi", "disability_percentage")).toBe("दिव्यांगता %");
    expect(getFactLabel("mr", "owns_four_wheeler")).toBe("चारचाकी वाहन");

    expect(getProvenanceLabel("en", "llm_extracted")).toBe("You said");
    expect(getProvenanceLabel("hi", "chip_selected")).toBe("चुना गया");
    expect(getProvenanceLabel("mr", "user_verified")).toBe("पडताळलेले");

    expect(formatFactValue("en", "annual_family_income_inr", 150000)).toBe(
      "₹1,50,000"
    );
    expect(formatFactValue("en", "disability_percentage", 80)).toBe("80%");
    expect(formatFactValue("hi", "owns_four_wheeler", false)).toBe("नहीं");
    expect(formatFactValue("mr", "has_disability", true)).toBe("होय");
    expect(formatFactValue("en", "occupation", "salaried_private")).toBe(
      "Salaried (private)"
    );
  });

  it("maps app languages to BCP-47 voice tags", () => {
    expect(langToBcp47("en")).toBe("en-IN");
    expect(langToBcp47("hi")).toBe("hi-IN");
    expect(langToBcp47("mr")).toBe("mr-IN");
  });
});
