import type { Lang } from "@/lib/i18n";

export interface SchemeMediaAsset {
  imageUrl: string;
  alt: { en: string; hi: string; mr: string };
  creditLabel: string;
  fallbackGradient: string;
  isCustomUpload?: boolean;
}

export interface IllustrationPreset {
  id: string;
  label: string;
  url: string;
}

export const ILLUSTRATION_PRESETS: IllustrationPreset[] = [
  {
    id: "scholarship",
    label: "Scholarship & Higher Education",
    url: "/illustrations/schemes/post-matric-pwd-scholarship.svg",
  },
  {
    id: "stipend",
    label: "Student Certificate & Stipend",
    url: "/illustrations/schemes/mh-ews-student-stipend.svg",
  },
  {
    id: "farming",
    label: "Farmers & Agriculture",
    url: "/illustrations/schemes/pm-kisan.svg",
  },
  {
    id: "women",
    label: "Women Empowerment & DBT",
    url: "/illustrations/schemes/majhi-ladki-bahin.svg",
  },
  {
    id: "disability",
    label: "Disability ID & Verification",
    url: "/illustrations/schemes/udid-card.svg",
  },
  {
    id: "pension",
    label: "Senior & Family Pension",
    url: "/illustrations/schemes/igndps-disability-pension.svg",
  },
  {
    id: "home",
    label: "Household & Monthly Support",
    url: "/illustrations/schemes/sanjay-gandhi-niradhar.svg",
  },
  {
    id: "business",
    label: "Micro-Business & Self-Employment",
    url: "/illustrations/schemes/nhfdc-divyangjan-loan.svg",
  },
  {
    id: "mobility",
    label: "Assistive Devices & Mobility",
    url: "/illustrations/schemes/adip-assistive-devices.svg",
  },
  {
    id: "transit",
    label: "Public Transport Concession",
    url: "/illustrations/schemes/mh-pwd-bus-pass.svg",
  },
  {
    id: "civic",
    label: "General Welfare Scheme",
    url: "/illustrations/schemes/default-scheme.svg",
  },
];

/**
 * Curated minimalist flat-vector SVG illustrations per scheme slug.
 * Stored locally under `/illustrations/schemes/*.svg` for instant rendering,
 * razor-sharp scaling, and cohesive warm sage/ochre editorial art direction.
 */
export const SCHEME_MEDIA: Record<string, SchemeMediaAsset> = {
  "udid-card": {
    imageUrl: "/illustrations/schemes/udid-card.svg",
    alt: {
      en: "Minimalist illustration of a verified UDID smart disability identity card",
      hi: "सत्यापित यूडीआईडी स्मार्ट दिव्यांग पहचान पत्र का चित्रण",
      mr: "पडताळणी केलेल्या यूडीआयडी स्मार्ट अपंगत्व ओळखपत्राचे चित्रण",
    },
    creditLabel: "Schemio Illustration",
    fallbackGradient: "from-[#eef4ec] to-[#d9e7cf] dark:from-[#1b2b24] dark:to-[#13201b]",
  },
  "igndps-disability-pension": {
    imageUrl: "/illustrations/schemes/igndps-disability-pension.svg",
    alt: {
      en: "Minimalist illustration of a senior citizen and caregiver with monthly pension support",
      hi: "मासिक पेंशन सहायता के साथ वरिष्ठ नागरिक और देखभालकर्ता का चित्रण",
      mr: "मासिक निवृत्तीवेतन सहाय्यासह ज्येष्ठ नागरिक आणि काळजीवाहकाचे चित्रण",
    },
    creditLabel: "Schemio Illustration",
    fallbackGradient: "from-[#f4f2e8] to-[#dde4cc] dark:from-[#1d2b24] dark:to-[#131f1a]",
  },
  "sanjay-gandhi-niradhar": {
    imageUrl: "/illustrations/schemes/sanjay-gandhi-niradhar.svg",
    alt: {
      en: "Minimalist illustration of a household home and monthly passbook support",
      hi: "घर और मासिक वित्तीय सहायता पासबुक का चित्रण",
      mr: "घर आणि मासिक आर्थिक आधार पासबुकचे चित्रण",
    },
    creditLabel: "Schemio Illustration",
    fallbackGradient: "from-[#f5f3e9] to-[#dce4cb] dark:from-[#1c2a24] dark:to-[#14201b]",
  },
  "adip-assistive-devices": {
    imageUrl: "/illustrations/schemes/adip-assistive-devices.svg",
    alt: {
      en: "Minimalist illustration of a person using modern assistive mobility equipment in a park",
      hi: "आधुनिक सहायक गतिशीलता उपकरण का उपयोग करते व्यक्ति का चित्रण",
      mr: "आधुनिक सहायक गतिशीलता उपकरण वापरणाऱ्या व्यक्तीचे चित्रण",
    },
    creditLabel: "Schemio Illustration",
    fallbackGradient: "from-[#edf4ec] to-[#d4e3c5] dark:from-[#192822] dark:to-[#121e19]",
  },
  "post-matric-pwd-scholarship": {
    imageUrl: "/illustrations/schemes/post-matric-pwd-scholarship.svg",
    alt: {
      en: "Minimalist illustration of a student studying with books, graduation cap, and laptop",
      hi: "किताबों, ग्रेजुएशन कैप और लैपटॉप के साथ पढ़ते छात्र का चित्रण",
      mr: "पुस्तके, पदवी टोपी आणि लॅपटॉपसह अभ्यास करणाऱ्या विद्यार्थ्याचे चित्रण",
    },
    creditLabel: "Schemio Illustration",
    fallbackGradient: "from-[#f2f5ec] to-[#dae5cb] dark:from-[#192924] dark:to-[#111d19]",
  },
  "mh-pwd-bus-pass": {
    imageUrl: "/illustrations/schemes/mh-pwd-bus-pass.svg",
    alt: {
      en: "Minimalist illustration of a state transport bus with concession travel pass",
      hi: "रियायती यात्रा पास के साथ राज्य परिवहन बस का चित्रण",
      mr: "सवलत प्रवास पाससह राज्य परिवहन बसचे चित्रण",
    },
    creditLabel: "Schemio Illustration",
    fallbackGradient: "from-[#ebf3f0] to-[#d2e2cc] dark:from-[#1b2923] dark:to-[#121d18]",
  },
  "nhfdc-divyangjan-loan": {
    imageUrl: "/illustrations/schemes/nhfdc-divyangjan-loan.svg",
    alt: {
      en: "Minimalist illustration of a small business shopfront and rising growth badge",
      hi: "लघु व्यवसाय और स्वरोज़गार प्रगति का चित्रण",
      mr: "लघुउद्योग आणि स्वयंरोजगार प्रगतीचे चित्रण",
    },
    creditLabel: "Schemio Illustration",
    fallbackGradient: "from-[#f5f3ea] to-[#dfe5cc] dark:from-[#212922] dark:to-[#151c17]",
  },
  "pm-kisan": {
    imageUrl: "/illustrations/schemes/pm-kisan.svg",
    alt: {
      en: "Minimalist illustration of an Indian farmer with green crop rows and tractor at sunrise",
      hi: "हरी फसलों और ट्रैक्टर के साथ भारतीय किसान का चित्रण",
      mr: "हिरव्या शेती व ट्रॅक्टरसह भारतीय शेतकऱ्याचे चित्रण",
    },
    creditLabel: "Schemio Illustration",
    fallbackGradient: "from-[#edf4ea] to-[#cde0b4] dark:from-[#192b1e] dark:to-[#111e15]",
  },
  "majhi-ladki-bahin": {
    imageUrl: "/illustrations/schemes/majhi-ladki-bahin.svg",
    alt: {
      en: "Minimalist illustration of a confident woman with direct benefit card and sunflowers",
      hi: "प्रत्यक्ष लाभ कार्ड के साथ आत्मनिर्भर महिला का चित्रण",
      mr: "थेट लाभ कार्डसह आत्मनिर्भर महिलेचे चित्रण",
    },
    creditLabel: "Schemio Illustration",
    fallbackGradient: "from-[#faf6ec] to-[#e4e6ce] dark:from-[#222723] dark:to-[#161c18]",
  },
  "demo-mh-pwd-skill-grant": {
    imageUrl: "/illustrations/schemes/demo-mh-pwd-skill-grant.svg",
    alt: {
      en: "Minimalist illustration of a laptop workstation for digital skill training",
      hi: "डिजिटल कौशल प्रशिक्षण के लिए लैपटॉप कार्यस्थल का चित्रण",
      mr: "डिजिटल कौशल्य प्रशिक्षणासाठी लॅपटॉप कार्यस्थळाचे चित्रण",
    },
    creditLabel: "Schemio Illustration",
    fallbackGradient: "from-[#eef4ec] to-[#d6e4c9] dark:from-[#1a2923] dark:to-[#121d18]",
  },
  "mh-ews-student-stipend": {
    imageUrl: "/illustrations/schemes/mh-ews-student-stipend.svg",
    alt: {
      en: "Minimalist illustration of a verified scholarship certificate with gold ribbon seal",
      hi: "स्वर्ण मुहर के साथ सत्यापित छात्रवृत्ति प्रमाणपत्र का चित्रण",
      mr: "सुवर्ण मोहोर असलेल्या शिष्यवृत्ती प्रमाणपत्राचे चित्रण",
    },
    creditLabel: "Schemio Illustration",
    fallbackGradient: "from-[#f6f4ea] to-[#dce4cb] dark:from-[#192924] dark:to-[#111d19]",
  },
};

const FALLBACK_MEDIA: SchemeMediaAsset = {
  imageUrl: "/illustrations/schemes/default-scheme.svg",
  alt: {
    en: "Minimalist illustration of a civic welfare portal building",
    hi: "सरकारी कल्याणकारी योजना पोर्टल का चित्रण",
    mr: "शासकीय कल्याणकारी योजना पोर्टलचे चित्रण",
  },
  creditLabel: "Schemio Illustration",
  fallbackGradient: "from-[#f2f5ec] to-[#d7e3c7] dark:from-[#1a2822] dark:to-[#121d18]",
};

/**
 * Resolves the cover artwork for a scheme:
 * 1. Admin-uploaded/configured `coverImageUrl` (if present on `scheme.metadata`)
 * 2. Curated minimalist flat-vector SVG illustration mapped by `slug`
 * 3. Tag-matched illustration for newly added scholarships/farmer/women schemes
 * 4. Minimalist civic fallback SVG
 */
export function getSchemeMedia(
  slug: string,
  options?: { coverImageUrl?: unknown; tags?: readonly string[] }
): SchemeMediaAsset {
  const customUrl =
    typeof options?.coverImageUrl === "string" &&
    options.coverImageUrl.trim().length > 0
      ? options.coverImageUrl.trim()
      : null;

  if (customUrl) {
    return {
      imageUrl: customUrl,
      alt: {
        en: `${slug} scheme cover artwork`,
        hi: `${slug} योजना चित्र`,
        mr: `${slug} योजना चित्र`,
      },
      creditLabel: customUrl.startsWith("/illustrations/")
        ? "Schemio Illustration"
        : "Admin Upload",
      fallbackGradient: FALLBACK_MEDIA.fallbackGradient,
      isCustomUpload: !customUrl.startsWith("/illustrations/"),
    };
  }

  if (SCHEME_MEDIA[slug]) {
    return SCHEME_MEDIA[slug]!;
  }

  const tags = options?.tags ?? [];
  if (tags.includes("scholarship") || tags.includes("student")) {
    return SCHEME_MEDIA["post-matric-pwd-scholarship"]!;
  }
  if (tags.includes("farmer")) {
    return SCHEME_MEDIA["pm-kisan"]!;
  }
  if (tags.includes("women")) {
    return SCHEME_MEDIA["majhi-ladki-bahin"]!;
  }
  if (tags.includes("pwd")) {
    return SCHEME_MEDIA["udid-card"]!;
  }

  return FALLBACK_MEDIA;
}

export function getSchemeMediaAlt(
  slug: string,
  lang: Lang,
  options?: { coverImageUrl?: unknown; tags?: readonly string[] }
): string {
  const media = getSchemeMedia(slug, options);
  return media.alt[lang] || media.alt.en;
}
