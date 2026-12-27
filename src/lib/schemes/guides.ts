import rawGuides from "@/data/scheme-guides.json";
import {
  SchemeGuidesMapSchema,
  type SchemeGuide,
  type SchemeGuidesMap,
} from "@/lib/types/guides";
import type { SchemeRuleDocument } from "@/lib/types/rules";

let cachedGuides: SchemeGuidesMap | null = null;

export function getAllSchemeGuides(): SchemeGuidesMap {
  if (!cachedGuides) {
    cachedGuides = SchemeGuidesMapSchema.parse(rawGuides);
  }
  return cachedGuides;
}

/**
 * Returns the localized application guide & YouTube metadata for a scheme,
 * synthesizing a clean fallback guide for any dynamically added scheme.
 */
export function getSchemeGuide(scheme: SchemeRuleDocument): SchemeGuide {
  const all = getAllSchemeGuides();
  const found = all[scheme.slug];
  if (found) return found;

  const meta = (scheme.metadata ?? {}) as {
    overview?: string;
    applicationSteps?: Array<{
      title: string;
      description: string;
      mode?: "online" | "hybrid" | "in_person";
    }>;
    youtubeVideoId?: string;
    youtubeUrl?: string;
  };

  const overviewText =
    typeof meta.overview === "string" && meta.overview.trim()
      ? meta.overview.trim()
      : `${scheme.benefitSummary}. Administered by ${scheme.department}.`;

  const customSteps =
    Array.isArray(meta.applicationSteps) && meta.applicationSteps.length > 0
      ? meta.applicationSteps.map((step) => ({
          title: { en: step.title, hi: step.title, mr: step.title },
          description: {
            en: step.description,
            hi: step.description,
            mr: step.description,
          },
          mode: step.mode ?? "online",
        }))
      : [
          {
            title: {
              en: "Prepare required documents",
              hi: "आवश्यक दस्तावेज़ तैयार करें",
              mr: "आवश्यक कागदपत्रे तयार ठेवा",
            },
            description: {
              en: "Collect your Step-0 identity/banking documents and supporting certificates listed above.",
              hi: "ऊपर सूचीबद्ध प्रारंभिक पहचान/बैंकिंग दस्तावेज़ और प्रमाणपत्र तैयार रखें।",
              mr: "वरील यादीतील प्राथमिक ओळख/बँक कागदपत्रे व दाखले तयार ठेवा.",
            },
            mode: "online" as const,
          },
          {
            title: {
              en: "Apply on the official portal",
              hi: "आधिकारिक पोर्टल पर आवेदन करें",
              mr: "अधिकृत पोर्टलवर अर्ज करा",
            },
            description: {
              en: `Open ${scheme.officialPortalUrl}, register with your Aadhaar-linked mobile number, upload documents, and save your acknowledgement receipt.`,
              hi: `${scheme.officialPortalUrl} खोलें, आधार-लिंक मोबाइल से पंजीकरण करें, दस्तावेज़ अपलोड करें और रसीद सहेजें।`,
              mr: `${scheme.officialPortalUrl} उघडा, आधार-संलग्न मोबाइलने नोंदणी करा, कागदपत्रे अपलोड करा व पावती जतन करा.`,
            },
            mode:
              scheme.applicationMode === "online_only"
                ? ("online" as const)
                : scheme.applicationMode === "in_person_required"
                  ? ("in_person" as const)
                  : ("hybrid" as const),
            portalUrl: scheme.officialPortalUrl,
          },
        ];

  return {
    slug: scheme.slug,
    overview: {
      en: overviewText,
      hi: overviewText,
      mr: overviewText,
    },
    applicationSteps: customSteps,
    youtube: {
      ...(typeof meta.youtubeVideoId === "string" && meta.youtubeVideoId
        ? { videoId: meta.youtubeVideoId }
        : {}),
      title: {
        en: `${scheme.name} — How to Apply`,
        hi: `${scheme.localizedNames.hi} — आवेदन कैसे करें`,
        mr: `${scheme.localizedNames.mr} — अर्ज कसा करावा`,
      },
      channelName: "Official Scheme Tutorials",
      searchQuery: `${scheme.name} how to apply online official portal`,
    },
  };
}

export function buildYouTubeSearchUrl(searchQuery: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`;
}
