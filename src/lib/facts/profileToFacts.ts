import type { DashboardProfile } from "@/lib/types/profile";
import type { FactProvenanceMap, UserProfileFacts } from "@/lib/types/facts";

export interface ProfileToFactsResult {
  facts: UserProfileFacts;
  provenance: FactProvenanceMap;
}

/**
 * Maps a sign-up / dashboard profile into canonical `UserProfileFacts` with
 * explicit provenance metadata.
 *
 * Important semantic choices:
 * - `salaried` maps to `salaried_private` tentatively because govt vs private
 *   is unknown; `has_govt_employee_in_family` is deliberately left `undefined`
 *   so the engine asks instead of assuming.
 * - `disabilityTier` `"40" | "80"` maps to `40 | 80` as **lower bounds** with
 *   provenance note `"tier lower bound"`, allowing Co-Pilot to refine exact %.
 */
export function profileToFacts(
  profile: DashboardProfile,
  nowIso: string = new Date().toISOString()
): ProfileToFactsResult {
  const facts: UserProfileFacts = {};
  const provenance: FactProvenanceMap = {};

  const set = <K extends keyof UserProfileFacts>(
    key: K,
    value: UserProfileFacts[K],
    note?: string
  ) => {
    if (value === undefined) return;
    facts[key] = value;
    provenance[key] = {
      value,
      source: "user_verified",
      ...(note ? { note } : {}),
      updatedAt: nowIso,
    };
  };

  set("age", profile.age);
  set("gender", profile.gender);
  set("state", profile.state);
  set("residence_area", profile.area);
  set("category", profile.category);
  set("income_band", profile.income);
  set("has_disability", profile.hasDisability);

  if (profile.occupation) {
    if (profile.occupation === "salaried") {
      set(
        "occupation",
        "salaried_private",
        "mapped from salaried; govt vs private status unconfirmed"
      );
    } else {
      set("occupation", profile.occupation);
    }
  }

  if (profile.hasDisability === true && profile.disabilityTier) {
    const pct = profile.disabilityTier === "80" ? 80 : 40;
    set("disability_percentage", pct, "tier lower bound");
  }

  return { facts, provenance };
}
