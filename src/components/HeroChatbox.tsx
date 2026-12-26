"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Mic, Square } from "lucide-react";
import {
  PromptBox,
  type PromptBoxStatus,
  type PromptEffort,
} from "@/components/ui/prompt-box";

export type HeroLanguage = "en" | "hi" | "mr";

interface ChatboxCopy {
  label: string;
  placeholders: string[];
  hint: string;
  efforts: PromptEffort[];
  micStartLabel: string;
  micStopLabel: string;
  listeningHint: string;
  submittedNotice: (text: string, effortLabel: string) => string;
}

const CHATBOX_COPY: Record<HeroLanguage, ChatboxCopy> = {
  en: {
    label: "Describe your situation to check government scheme eligibility",
    placeholders: [
      "Ask in English, Hindi, or Marathi…",
      "e.g. 62yo widow in Maharashtra, ₹60k income…",
      "e.g. 40% disability pension & UDID steps…",
    ],
    hint: "Hold to verify deeper",
    efforts: [
      { id: "quick", label: "Quick check" },
      { id: "verify", label: "Verify rules", color: "#758A59" },
      { id: "deep", label: "Deep audit", color: "#D97736" },
    ],
    micStartLabel: "Speak in English, Hindi, or Marathi",
    micStopLabel: "Stop voice recording",
    listeningHint: "Listening… tap stop when done",
    submittedNotice: (text, effortLabel) =>
      `${effortLabel}: “${text.slice(0, 72)}${text.length > 72 ? "…" : ""}”`,
  },
  hi: {
    label: "सरकारी योजनाओं की पात्रता जांचने के लिए अपनी जानकारी लिखें",
    placeholders: [
      "हिंदी, मराठी या अंग्रेज़ी में पूछें…",
      "उदा. महाराष्ट्र में 62 वर्ष, ₹60,000 आय…",
      "उदा. दिव्यांग पेंशन और UDID के चरण…",
    ],
    hint: "गहरी जांच के लिए दबाए रखें",
    efforts: [
      { id: "quick", label: "त्वरित जांच" },
      { id: "verify", label: "नियम सत्यापन", color: "#758A59" },
      { id: "deep", label: "गहन जांच", color: "#D97736" },
    ],
    micStartLabel: "हिंदी, मराठी या अंग्रेज़ी में बोलें",
    micStopLabel: "वॉइस रिकॉर्डिंग रोकें",
    listeningHint: "सुन रहा है… बोलने के बाद रोकें",
    submittedNotice: (text, effortLabel) =>
      `${effortLabel}: “${text.slice(0, 64)}${text.length > 64 ? "…" : ""}”`,
  },
  mr: {
    label: "शासकीय योजनांची पात्रता तपासण्यासाठी तुमची माहिती लिहा",
    placeholders: [
      "मराठी, हिंदी किंवा इंग्रजीत विचारा…",
      "उदा. महाराष्ट्रातील 62 वर्षे, ₹60,000 उत्पन्न…",
      "उदा. दिव्यांग पेन्शन आणि UDID पायऱ्या…",
    ],
    hint: "सखोल तपासणीसाठी दाबून ठेवा",
    efforts: [
      { id: "quick", label: "त्वरित तपासणी" },
      { id: "verify", label: "नियम पडताळणी", color: "#758A59" },
      { id: "deep", label: "सखोल ऑडिट", color: "#D97736" },
    ],
    micStartLabel: "मराठी, हिंदी किंवा इंग्रजीत बोला",
    micStopLabel: "व्हॉइस रेकॉर्डिंग थांबवा",
    listeningHint: "ऐकत आहे… बोलून झाल्यावर थांबवा",
    submittedNotice: (text, effortLabel) =>
      `${effortLabel}: “${text.slice(0, 64)}${text.length > 64 ? "…" : ""}”`,
  },
};

const MIC_SPRING = { type: "spring", duration: 0.35, bounce: 0.15 } as const;

interface HeroChatboxProps {
  lang: HeroLanguage;
  onAnnounce: (message: string) => void;
}

export function HeroChatbox({ lang, onAnnounce }: HeroChatboxProps) {
  const reduced = !!useReducedMotion();
  const [value, setValue] = useState("");
  const [status, setStatus] = useState<PromptBoxStatus>("idle");
  const [isListening, setIsListening] = useState(false);
  const [submittedPreview, setSubmittedPreview] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  const copy = CHATBOX_COPY[lang];

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleSubmit = (prompt: string, effort: PromptEffort) => {
    setIsListening(false);
    setStatus("streaming");
    const notice = copy.submittedNotice(prompt, effort.label);
    setSubmittedPreview(notice);
    onAnnounce(notice);

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setStatus("idle");
      timerRef.current = null;
    }, 1600);
  };

  const handleStop = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setStatus("idle");
    onAnnounce("Eligibility check stopped");
  };

  const handleMicToggle = () => {
    const next = !isListening;
    setIsListening(next);
    onAnnounce(next ? copy.listeningHint : "Voice recording stopped");
  };

  const listeningIndicator = (
    <AnimatePresence initial={false} mode="popLayout">
      {isListening && (
        <motion.div
          key="listening"
          initial={reduced ? { opacity: 0 } : { opacity: 0, x: -6 }}
          animate={reduced ? { opacity: 1 } : { opacity: 1, x: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, x: -6 }}
          transition={reduced ? { duration: 0.15 } : MIC_SPRING}
          className="inline-flex min-w-0 items-center gap-2 rounded-full bg-[var(--color-bg-surface-hover)] px-2.5 py-1 text-[0.75rem] font-medium text-[var(--color-text-heading)]"
        >
          <span
            aria-hidden="true"
            className="flex h-3 items-center gap-[2px] text-[var(--color-text-error)]"
          >
            {[0, 1, 2].map((bar) => (
              <motion.span
                key={bar}
                className="w-[2.5px] origin-center rounded-full bg-current"
                style={{ height: 10 }}
                animate={
                  reduced
                    ? { scaleY: 0.65 }
                    : { scaleY: [0.35, 1, 0.45, 0.85, 0.35] }
                }
                transition={
                  reduced
                    ? { duration: 0 }
                    : {
                        duration: 0.9,
                        repeat: Infinity,
                        ease: "easeInOut",
                        delay: bar * 0.14,
                      }
                }
              />
            ))}
          </span>
          <span className="truncate">{copy.listeningHint}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );

  const micButton = (
    <button
      type="button"
      onClick={handleMicToggle}
      aria-pressed={isListening}
      aria-label={isListening ? copy.micStopLabel : copy.micStartLabel}
      className={`schemio-btn relative inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]/40 ${
        isListening
          ? "bg-[var(--color-text-error)] text-white"
          : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
      }`}
    >
      {isListening && !reduced && (
        <motion.span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full border border-[var(--color-text-error)]"
          initial={{ scale: 1, opacity: 0.65 }}
          animate={{ scale: 1.45, opacity: 0 }}
          transition={{ duration: 1.25, repeat: Infinity, ease: "easeOut" }}
        />
      )}
      <AnimatePresence initial={false} mode="wait">
        {isListening ? (
          <motion.span
            key="stop"
            initial={reduced ? { opacity: 0 } : { scale: 0.65, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { scale: 0.65, opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="flex items-center justify-center"
          >
            <Square
              className="h-3.5 w-3.5 shrink-0 fill-current"
              aria-hidden="true"
            />
          </motion.span>
        ) : (
          <motion.span
            key="mic"
            initial={reduced ? { opacity: 0 } : { scale: 0.65, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { scale: 0.65, opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="flex items-center justify-center"
          >
            <Mic
              className="h-[17px] w-[17px] shrink-0"
              strokeWidth={1.85}
              aria-hidden="true"
            />
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );

  return (
    <div className="hero-reveal hero-reveal-3 mt-7 w-full max-w-[560px] text-start sm:mt-8">
      <PromptBox
        value={value}
        onValueChange={setValue}
        onSubmit={handleSubmit}
        status={status}
        onStop={handleStop}
        efforts={copy.efforts}
        placeholder={copy.placeholders}
        hint={copy.hint}
        actions={listeningIndicator}
        endActions={micButton}
        inputProps={{
          "aria-label": copy.label,
          name: "situation",
        }}
        className="w-full"
      />

      {submittedPreview && (
        <p className="mt-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface-muted)] px-4 py-2 text-center text-[0.8125rem] font-medium text-[var(--color-text-primary)] backdrop-blur-md">
          {submittedPreview}
        </p>
      )}
    </div>
  );
}
