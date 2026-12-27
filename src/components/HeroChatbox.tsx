"use client";

import { useRouter } from "next/navigation";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Loader2 } from "lucide-react";
import { saveHeroHandoff } from "@/components/copilot/HeroHandoff";
import {
  PromptBox,
  type PromptBoxStatus,
  type PromptEffort,
} from "@/components/ui/prompt-box";
import type { RecorderState } from "@/lib/voice/recorder-core";
import { VoiceMicButton } from "./VoiceMicButton";

export type HeroLanguage = "en" | "hi" | "mr";

interface ChatboxCopy {
  label: string;
  placeholders: string[];
  hint: string;
  efforts: PromptEffort[];
  micStartLabel: string;
  micStopLabel: string;
  micProcessingLabel: string;
  micUnavailableLabel: string;
  listeningHint: string;
  processingHint: string;
  capturedHint: string;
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
    hint: "Hold for deeper explanation",
    efforts: [
      { id: "quick", label: "Quick", color: "#758A59" },
      { id: "deep", label: "Deep explain", color: "#55673F" },
    ],
    micStartLabel: "Speak in English, Hindi, or Marathi",
    micStopLabel: "Stop voice recording",
    micProcessingLabel: "Processing voice… click to cancel",
    micUnavailableLabel: "Voice input unavailable — configure SARVAM_API_KEY",
    listeningHint: "Listening… tap stop when done",
    processingHint: "Processing…",
    capturedHint: "Voice captured",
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
    hint: "विस्तृत व्याख्या के लिए दबाए रखें",
    efforts: [
      { id: "quick", label: "त्वरित", color: "#758A59" },
      { id: "deep", label: "विस्तृत", color: "#55673F" },
    ],
    micStartLabel: "हिंदी, मराठी या अंग्रेज़ी में बोलें",
    micStopLabel: "वॉइस रिकॉर्डिंग रोकें",
    micProcessingLabel: "आवाज़ प्रोसेस हो रही है… रद्द करने के लिए दबाएं",
    micUnavailableLabel: "वॉइस इनपुट उपलब्ध नहीं है — SARVAM_API_KEY जोड़ें",
    listeningHint: "सुन रहा है… बोलने के बाद रोकें",
    processingHint: "प्रोसेस हो रहा है…",
    capturedHint: "आवाज़ दर्ज की गई",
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
    hint: "सविस्तर माहितीसाठी दाबून ठेवा",
    efforts: [
      { id: "quick", label: "त्वरित", color: "#758A59" },
      { id: "deep", label: "सविस्तर", color: "#55673F" },
    ],
    micStartLabel: "मराठी, हिंदी किंवा इंग्रजीत बोला",
    micStopLabel: "व्हॉइस रेकॉर्डिंग थांबवा",
    micProcessingLabel: "आवाज तपासत आहे… रद्द करण्यासाठी दाबा",
    micUnavailableLabel: "व्हॉइस इनपुट उपलब्ध नाही — SARVAM_API_KEY जोडा",
    listeningHint: "ऐकत आहे… बोलून झाल्यावर थांबवा",
    processingHint: "प्रक्रिया सुरू…",
    capturedHint: "आवाज नोंदवला",
    submittedNotice: (text, effortLabel) =>
      `${effortLabel}: “${text.slice(0, 64)}${text.length > 64 ? "…" : ""}”`,
  },
};

const MIC_SPRING = { type: "spring", duration: 0.35, bounce: 0.15 } as const;
const LANG_TO_BCP47: Record<HeroLanguage, string> = {
  en: "en-IN",
  hi: "hi-IN",
  mr: "mr-IN",
};

interface HeroChatboxProps {
  lang: HeroLanguage;
  onAnnounce: (message: string) => void;
  onNavigating?: () => void;
}

export function HeroChatbox({
  lang,
  onAnnounce,
  onNavigating,
}: HeroChatboxProps) {
  const router = useRouter();
  const reduced = !!useReducedMotion();
  const [value, setValue] = useState("");
  const [status, setStatus] = useState<PromptBoxStatus>("idle");
  const [micState, setMicState] = useState<RecorderState>("idle");
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  const copy = CHATBOX_COPY[lang];

  // Prefetch /copilot so submitting from the hero transitions instantaneously
  useEffect(() => {
    router.prefetch("/copilot");
  }, [router]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleSubmit = (prompt: string, effort: PromptEffort) => {
    const clean = prompt.trim();
    if (!clean) return;
    setStatus("streaming");
    const detailLevel = effort.id === "deep" ? "deep" : "quick";
    saveHeroHandoff({ text: clean, language: lang, detailLevel });
    try {
      window.localStorage.setItem("schemio-lang", lang);
    } catch {
      // Ignore storage errors
    }
    onAnnounce(copy.submittedNotice(clean, effort.label));
    onNavigating?.();

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      router.push("/copilot");
    }, reduced ? 40 : 220);
  };

  const handleStop = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setStatus("idle");
    onAnnounce("Eligibility check stopped");
  };

  const handleTranscript = useCallback((transcript: string) => {
    const clean = transcript.trim();
    if (!clean) return;
    // Append with a space so users can review or edit before submitting
    setValue((prev) => {
      const base = prev.trimEnd();
      return base ? `${base} ${clean}` : clean;
    });
    setMicError(null);
  }, []);

  const handleMicStateChange = useCallback(
    (nextState: RecorderState, nextLevel: number, nextError: string | null) => {
      setMicState(nextState);
      setMicLevel(nextLevel);
      setMicError(nextError);
    },
    []
  );

  const isRecording = micState === "recording" || micState === "requesting";
  const isProcessing = micState === "processing";

  // Drive the 3-bar level meter directly from Web Audio RMS energy (no fake animation)
  const barMultipliers = [0.72, 1, 0.8];

  const listeningIndicator = (
    <AnimatePresence initial={false} mode="popLayout">
      {isRecording && (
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
            {barMultipliers.map((mult, bar) => {
              const scaleY = reduced
                ? 0.65
                : Math.min(1, Math.max(0.28, 0.28 + micLevel * 0.72 * mult));
              return (
                <span
                  key={bar}
                  className="w-[2.5px] origin-center rounded-full bg-current transition-transform duration-75"
                  style={{ height: 10, transform: `scaleY(${scaleY})` }}
                />
              );
            })}
          </span>
          <span className="truncate">{copy.listeningHint}</span>
        </motion.div>
      )}
      {isProcessing && (
        <motion.div
          key="processing"
          initial={reduced ? { opacity: 0 } : { opacity: 0, x: -6 }}
          animate={reduced ? { opacity: 1 } : { opacity: 1, x: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, x: -6 }}
          transition={reduced ? { duration: 0.15 } : MIC_SPRING}
          className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-[var(--color-bg-surface-hover)] px-2.5 py-1 text-[0.75rem] font-medium text-[var(--color-text-heading)]"
        >
          <Loader2
            className={`h-3 w-3 shrink-0 ${reduced ? "" : "animate-spin"}`}
            aria-hidden="true"
          />
          <span className="truncate">{copy.processingHint}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );

  const micButton = (
    <VoiceMicButton
      language={LANG_TO_BCP47[lang]}
      onTranscript={handleTranscript}
      onAnnounce={onAnnounce}
      onStateChange={handleMicStateChange}
      labels={{
        start: copy.micStartLabel,
        stop: copy.micStopLabel,
        processing: copy.micProcessingLabel,
        unavailable: copy.micUnavailableLabel,
        listeningAnnounce: copy.listeningHint,
        processingAnnounce: copy.processingHint,
        capturedAnnounce: copy.capturedHint,
      }}
    />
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

      {micError && (
        <p
          role="alert"
          className="mt-2.5 rounded-xl border border-[var(--color-text-error)]/30 bg-[var(--color-text-error)]/10 px-4 py-2 text-center text-[0.8125rem] font-medium text-[var(--color-text-error)] backdrop-blur-md"
        >
          {micError}
        </p>
      )}
    </div>
  );
}
