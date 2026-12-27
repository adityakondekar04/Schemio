"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { chunkTextForTts, MAX_TTS_CHARS } from "@/lib/ai/voice-utils";
import { SpeechQueueController } from "@/lib/voice/speech-queue";

export const READ_ALOUD_STORAGE_KEY = "schemio-read-aloud";

export interface UseSpeechResult {
  speak: (text: string, language: string) => Promise<void>;
  stop: () => void;
  isSpeaking: boolean;
  error: string | null;
  readAloud: boolean;
  setReadAloud: (enabled: boolean) => void;
}

export function useSpeech(): UseSpeechResult {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [readAloud, setReadAloudState] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const controllerRef = useRef<SpeechQueueController | null>(null);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(READ_ALOUD_STORAGE_KEY);
      if (stored === "true") setReadAloudState(true);
    } catch {
      // Ignore blocked storage
    }

    const controller = new SpeechQueueController(
      async (chunk, language, signal) => {
        const res = await fetch("/api/voice/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: chunk, language }),
          signal,
        });
        const json = (await res.json().catch(() => null)) as
          | {
              ok: true;
              data: { audioBase64: string; mimeType: string };
            }
          | { ok: false }
          | null;

        if (!res.ok || !json || !json.ok) {
          throw new Error("TTS request failed");
        }
        return json.data;
      },
      async (audio, signal) => {
        await new Promise<void>((resolve, reject) => {
          if (signal.aborted) {
            reject(Object.assign(new Error("Aborted"), { name: "AbortError" }));
            return;
          }

          const el = new Audio(`data:${audio.mimeType};base64,${audio.audioBase64}`);
          audioRef.current = el;

          const cleanup = () => {
            el.onended = null;
            el.onerror = null;
            signal.removeEventListener("abort", onAbort);
            if (audioRef.current === el) {
              audioRef.current = null;
            }
          };

          const onAbort = () => {
            el.pause();
            el.currentTime = 0;
            cleanup();
            reject(Object.assign(new Error("Aborted"), { name: "AbortError" }));
          };

          el.onended = () => {
            cleanup();
            resolve();
          };
          el.onerror = () => {
            cleanup();
            reject(new Error("Audio playback failed"));
          };

          signal.addEventListener("abort", onAbort, { once: true });
          void el.play().catch((playErr) => {
            cleanup();
            reject(playErr);
          });
        });
      },
      {
        onSpeakingChange: (speaking) => setIsSpeaking(speaking),
        onError: (msg) => setError(msg),
      }
    );

    controllerRef.current = controller;

    return () => {
      controller.stop();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      controllerRef.current = null;
    };
  }, []);

  const setReadAloud = useCallback((enabled: boolean) => {
    setReadAloudState(enabled);
    try {
      window.localStorage.setItem(READ_ALOUD_STORAGE_KEY, String(enabled));
    } catch {
      // Ignore blocked storage
    }
    if (!enabled) {
      controllerRef.current?.stop();
    }
  }, []);

  const stop = useCallback(() => {
    controllerRef.current?.stop();
  }, []);

  const speak = useCallback(async (text: string, language: string) => {
    const chunks = chunkTextForTts(text, MAX_TTS_CHARS);
    if (chunks.length === 0) return;
    await controllerRef.current?.runChunks(chunks, language);
  }, []);

  return {
    speak,
    stop,
    isSpeaking,
    error,
    readAloud,
    setReadAloud,
  };
}
