import type { DashboardProfile } from "@/lib/types/profile";
import type {
  CopilotUiAction,
  CopilotWorkflowState,
} from "@/lib/chat/workflow";
import { hydrateWorkflowState } from "@/lib/chat/workflow";
import type {
  PivotRecommendation,
  SchemeEvaluation,
  SupportedLanguage,
} from "@/lib/engine";
import { profileToFacts } from "@/lib/facts/profileToFacts";
import {
  FactProvenanceSchema,
  UserProfileFactsSchema,
  VALID_FACT_KEYS,
  type FactKey,
  type FactProvenanceMap,
  type UserProfileFacts,
} from "@/lib/types/facts";

export const MAX_CHAT_MESSAGES = 30;

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  factPatch?: Partial<UserProfileFacts>;
  uiActions?: CopilotUiAction[];
}

export interface ChatEvaluationSnapshot {
  asked: FactKey[];
  schemes: SchemeEvaluation[];
  pivots: PivotRecommendation[];
  readyForReview: boolean;
  workflow?: CopilotWorkflowState;
  uiActions?: CopilotUiAction[];
  mode?: "qwen" | "mock";
  updatedAt: string;
}

export interface ChatState {
  facts: UserProfileFacts;
  provenance: FactProvenanceMap;
  messages: ChatMessage[];
  asked: FactKey[];
  workflow?: CopilotWorkflowState;
  language: SupportedLanguage;
  caregiverMode: boolean;
}

export interface SessionStarterChip {
  label: string;
  message: string;
}

export interface LocalizedSessionStarter {
  initialPrompt: string;
  quickChips: SessionStarterChip[];
}

const SESSION_STARTERS: Record<
  SupportedLanguage,
  { self: LocalizedSessionStarter; caregiver: LocalizedSessionStarter }
> = {
  en: {
    self: {
      initialPrompt:
        "Tell me a little about yourself — your age, state, occupation, income, or any certified disability — and I'll check official eligibility rules with citations.",
      quickChips: [
        {
          label: "Student with 40%+ disability",
          message:
            "I am a 20 year old student in Maharashtra with 50% disability and family income under 2 lakh.",
        },
        {
          label: "Farmer in Maharashtra",
          message:
            "I am a 45 year old farmer in Maharashtra with agricultural land.",
        },
        {
          label: "Severe disability (80%+) pension",
          message:
            "I am 50 years old in Maharashtra with 80% locomotor disability and BPL card.",
        },
        {
          label: "Women's DBT scheme check",
          message:
            "I am a 35 year old woman in Maharashtra with annual family income 1.5 lakh.",
        },
      ],
    },
    caregiver: {
      initialPrompt:
        "Tell me about the family member or person you are helping — their age, state, income, and any certified disability — and I'll check which schemes they qualify for.",
      quickChips: [
        {
          label: "Parent with 80%+ disability",
          message:
            "My father is 62 years old in Maharashtra with 80% locomotor disability and a BPL card.",
        },
        {
          label: "Student with 50% disability",
          message:
            "My sister is a 20 year old student in Pune with 50% visual disability and family income 45,000.",
        },
        {
          label: "Mother — Ladki Bahin check",
          message:
            "My mother is 55 years old in Maharashtra, homemaker, family income 1.8 lakh.",
        },
      ],
    },
  },
  hi: {
    self: {
      initialPrompt:
        "अपने बारे में थोड़ा बताएं — आपकी उम्र, राज्य, काम, सालाना आय या दिव्यांगता प्रतिशत — मैं आधिकारिक नियमों के आधार पर आपकी पात्रता जाँचूँगा।",
      quickChips: [
        {
          label: "40%+ दिव्यांग छात्र",
          message:
            "मैं महाराष्ट्र का 20 साल का छात्र हूँ, 50% दिव्यांगता है और सालाना आय 2 लाख है।",
        },
        {
          label: "महाराष्ट्र का किसान",
          message:
            "मैं महाराष्ट्र का 45 साल का किसान हूँ और मेरे पास खेती की ज़मीन है।",
        },
        {
          label: "80%+ गंभीर दिव्यांग पेंशन",
          message:
            "मेरी उम्र 52 साल है, महाराष्ट्र में रहता हूँ, 80% दिव्यांगता है और BPL कार्ड है।",
        },
      ],
    },
    caregiver: {
      initialPrompt:
        "जिस व्यक्ति की आप मदद कर रहे हैं उनके बारे में बताएं — उनकी उम्र, राज्य, आय और दिव्यांगता प्रतिशत — मैं उनके लिए सही योजनाएँ जाँचूँगा।",
      quickChips: [
        {
          label: "पिताजी (80%+ दिव्यांग)",
          message: "मेरे पिताजी 62 साल के हैं, अस्सी प्रतिशत विकलांगता है।",
        },
        {
          label: "माँ — लाडकी बहीण जाँच",
          message:
            "मेरी माँ महाराष्ट्र में रहती हैं, उम्र 58 साल है, सालाना आय 1.8 लाख है।",
        },
      ],
    },
  },
  mr: {
    self: {
      initialPrompt:
        "तुमच्याबद्दल थोडक्यात सांगा — तुमचे वय, राज्य, व्यवसाय, वार्षिक उत्पन्न किंवा अपंगत्वाची टक्केवारी — मी अधिकृत नियमांनुसार पात्रता तपासतो.",
      quickChips: [
        {
          label: "40%+ अपंग विद्यार्थी",
          message:
            "मी महाराष्ट्रातील 20 वर्षांची विद्यार्थिनी आहे, 50% अपंगत्व आहे आणि उत्पन्न 2 लाख आहे.",
        },
        {
          label: "महाराष्ट्रातील शेतकरी",
          message: "मी महाराष्ट्रातील 45 वर्षांचा शेतकरी आहे आणि माझी शेती आहे.",
        },
        {
          label: "गृहिणी — लाडकी बहीण तपासणी",
          message: "मी महाराष्ट्रात राहते, वय 40, गृहिणी, वार्षिक उत्पन्न 1.5 लाख आहे.",
        },
      ],
    },
    caregiver: {
      initialPrompt:
        "तुम्ही ज्यांची मदत करत आहात त्यांच्याबद्दल सांगा — त्यांचे वय, राज्य, उत्पन्न आणि अपंगत्वाची टक्केवारी — मी त्यांच्यासाठी पात्र योजना तपासतो.",
      quickChips: [
        {
          label: "वडील (80%+ अपंगत्व)",
          message:
            "माझे वडील 62 वर्षांचे आहेत, महाराष्ट्रात राहतात, 80% अपंगत्व आहे.",
        },
        {
          label: "आई — लाडकी बहीण तपासणी",
          message:
            "माझी आई महाराष्ट्रात राहते, वय 55, गृहिणी, कुटुंबाचे उत्पन्न 1.8 लाख आहे.",
        },
      ],
    },
  },
};

export function getSessionStarter(
  language: SupportedLanguage,
  caregiverMode: boolean
): LocalizedSessionStarter {
  const langBundle = SESSION_STARTERS[language] ?? SESSION_STARTERS.en;
  return caregiverMode ? langBundle.caregiver : langBundle.self;
}

/**
 * Caps message history to the most recent `MAX_CHAT_MESSAGES` (30) entries.
 */
export function trimMessages(
  messages: readonly ChatMessage[],
  maxMessages: number = MAX_CHAT_MESSAGES
): ChatMessage[] {
  if (messages.length <= maxMessages) {
    return [...messages];
  }
  return messages.slice(messages.length - maxMessages);
}

/**
 * Seeds initial `facts` and `user_verified` provenance from a signed-in user's
 * stored profile JSON using Shift 02's `profileToFacts()`.
 */
export function seedFactsFromUserProfile(
  profileJson: unknown,
  nowIso: string = new Date().toISOString()
): { facts: UserProfileFacts; provenance: FactProvenanceMap } {
  if (!profileJson || typeof profileJson !== "object" || Array.isArray(profileJson)) {
    return { facts: {}, provenance: {} };
  }
  const raw = profileJson as Partial<DashboardProfile>;
  const profile: DashboardProfile = {
    name: typeof raw.name === "string" ? raw.name : "",
    language:
      raw.language === "hi" || raw.language === "mr" ? raw.language : "en",
    role: raw.role === "caregiver" ? "caregiver" : "self",
    ...(typeof raw.age === "number" ? { age: raw.age } : {}),
    ...(raw.gender ? { gender: raw.gender } : {}),
    ...(typeof raw.state === "string" ? { state: raw.state } : {}),
    ...(raw.area ? { area: raw.area } : {}),
    ...(raw.occupation ? { occupation: raw.occupation } : {}),
    ...(raw.category ? { category: raw.category } : {}),
    ...(raw.income ? { income: raw.income } : {}),
    ...(typeof raw.hasDisability === "boolean"
      ? { hasDisability: raw.hasDisability }
      : {}),
    ...(raw.disabilityTier ? { disabilityTier: raw.disabilityTier } : {}),
  };

  return profileToFacts(profile, nowIso);
}

/**
 * Safely hydrates persisted Prisma `Session` JSONB columns into a typed `ChatState`.
 */
export function hydrateChatState(row: {
  language: string;
  caregiverMode: boolean;
  factsJson: unknown;
  provenanceJson: unknown;
  messagesJson: unknown;
  evaluationSnapshotJson: unknown;
}): ChatState {
  const language: SupportedLanguage =
    row.language === "hi" || row.language === "mr" ? row.language : "en";

  const parsedFacts = UserProfileFactsSchema.safeParse(row.factsJson);
  const facts: UserProfileFacts = parsedFacts.success ? parsedFacts.data : {};

  const provenance: FactProvenanceMap = {};
  if (
    row.provenanceJson &&
    typeof row.provenanceJson === "object" &&
    !Array.isArray(row.provenanceJson)
  ) {
    for (const [key, entry] of Object.entries(
      row.provenanceJson as Record<string, unknown>
    )) {
      if (!VALID_FACT_KEYS.has(key)) continue;
      const parsedEntry = FactProvenanceSchema.safeParse(entry);
      if (parsedEntry.success) {
        provenance[key as FactKey] = parsedEntry.data;
      }
    }
  }

  const messages: ChatMessage[] = Array.isArray(row.messagesJson)
    ? row.messagesJson.filter(
        (m): m is ChatMessage =>
          Boolean(m) &&
          typeof m === "object" &&
          ((m as ChatMessage).role === "user" ||
            (m as ChatMessage).role === "assistant") &&
          typeof (m as ChatMessage).content === "string"
      )
    : [];

  let asked: FactKey[] = [];
  if (
    row.evaluationSnapshotJson &&
    typeof row.evaluationSnapshotJson === "object" &&
    !Array.isArray(row.evaluationSnapshotJson)
  ) {
    const rawAsked = (row.evaluationSnapshotJson as { asked?: unknown }).asked;
    if (Array.isArray(rawAsked)) {
      asked = rawAsked.filter(
        (k): k is FactKey => typeof k === "string" && VALID_FACT_KEYS.has(k)
      );
    }
  }

  const workflow = hydrateWorkflowState(row.evaluationSnapshotJson, facts);

  return {
    facts,
    provenance,
    messages: trimMessages(messages),
    asked,
    workflow,
    language,
    caregiverMode: Boolean(row.caregiverMode),
  };
}
