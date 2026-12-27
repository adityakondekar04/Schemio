"use client";

import AITextLoading from "@/components/kokonutui/ai-text-loading";
import type { WorkflowPhase } from "@/lib/chat/workflow";
import type { Lang } from "@/lib/i18n";

export type ThinkingContext =
  | "discovery"
  | "document_collection"
  | "document_verifying"
  | "application_guidance";

interface ContextualThinkingProps {
  lang: Lang;
  phase: WorkflowPhase;
  context?: ThinkingContext;
}

const CONTEXT_TEXTS: Record<Lang, Record<ThinkingContext, string[]>> = {
  en: {
    discovery: [
      "Understanding your requirements...",
      "Finding relevant government schemes...",
      "Checking your eligibility...",
    ],
    document_collection: [
      "Updating your document checklist...",
      "Checking required prerequisites...",
      "Preparing next question...",
    ],
    document_verifying: [
      "Reviewing your documents...",
      "Validating document format...",
    ],
    application_guidance: [
      "Preparing your application...",
      "Organizing official portal steps...",
    ],
  },
  hi: {
    discovery: [
      "आपकी आवश्यकताएँ समझ रहे हैं...",
      "संबंधित सरकारी योजनाएँ खोज रहे हैं...",
      "आपकी पात्रता जाँच रहे हैं...",
    ],
    document_collection: [
      "आपकी दस्तावेज़ सूची अपडेट कर रहे हैं...",
      "आवश्यक दस्तावेज़ जाँच रहे हैं...",
    ],
    document_verifying: [
      "आपके दस्तावेज़ की समीक्षा कर रहे हैं...",
      "फ़ाइल प्रारूप सत्यापित कर रहे हैं...",
    ],
    application_guidance: [
      "आपका आवेदन मार्गदर्शन तैयार कर रहे हैं...",
      "आधिकारिक पोर्टल चरण सहेज रहे हैं...",
    ],
  },
  mr: {
    discovery: [
      "तुमच्या गरजा समजून घेत आहोत...",
      "योग्य सरकारी योजना शोधत आहोत...",
      "तुमची पात्रता तपासत आहोत...",
    ],
    document_collection: [
      "तुमची कागदपत्र यादी अद्यतनित करत आहोत...",
      "आवश्यक कागदपत्रे तपासत आहोत...",
    ],
    document_verifying: [
      "तुमच्या कागदपत्रांची पडताळणी करत आहोत...",
      "फाइल स्वरूप तपासत आहोत...",
    ],
    application_guidance: [
      "अर्ज प्रक्रिया तयार करत आहोत...",
      "अधिकृत पोर्टल टप्पे मांडत आहोत...",
    ],
  },
};

export function ContextualThinking({
  lang,
  phase,
  context,
}: ContextualThinkingProps) {
  const resolvedContext: ThinkingContext =
    context ??
    (phase === "application_guidance"
      ? "application_guidance"
      : phase === "document_collection"
        ? "document_collection"
        : "discovery");

  const texts =
    CONTEXT_TEXTS[lang]?.[resolvedContext] ??
    CONTEXT_TEXTS.en[resolvedContext];

  return (
    <div className="inline-flex items-center gap-2.5 rounded-2xl border border-[var(--color-border-hairline)] bg-[var(--color-bg-elevated)] px-3.5 py-2 shadow-[var(--shadow-dash-surface)]">
      <span
        aria-hidden="true"
        className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-[var(--color-accent-solid)]"
      />
      <AITextLoading
        texts={texts}
        interval={1700}
        label={texts[0] ?? "Processing"}
        showElapsed
        className="justify-start gap-2 text-[0.8125rem] font-medium text-[var(--color-text-heading)]"
      />
    </div>
  );
}
