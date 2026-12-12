"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      0: { transcript: string };
    };
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

/**
 * Розбиває продиктований українською текст на окремі задачі для ранкового списку.
 */
export function splitVoiceToTasks(rawText: string): string[] {
  const cleaned = rawText.trim();
  if (!cleaned) return [];

  // Замінюємо усні розділювачі на перенос рядка
  const normalized = cleaned
    .replace(/\r?\n+/g, "\n")
    .replace(/[;•]+/g, "\n")
    .replace(/\.\s+/g, "\n")
    .replace(
      /(?:^|[\s,])(?:перше|друге|третє|четверте|п['’]?яте|шосте|сьоме|восьме|дев['’]?яте|десяте)(?:[\s,.:-]+|$)/gi,
      "\n"
    )
    .replace(
      /(?:^|[\s,])(?:задача\s*\d+|пункт\s*\d+|наступна\s+задача|ще\s+одна\s+задача|наступне)(?:[\s,.:-]+|$)/gi,
      "\n"
    )
    .replace(
      /(?:,\s*|\s+)(?:а\s+також|і\s+ще|та\s+ще|потім|далі|плюс|також)\s+/gi,
      "\n"
    );

  const lines = normalized
    .split("\n")
    .map((line) =>
      line
        .replace(/^[\s,.\-–—:;•\d)]+/, "")
        .replace(/^(?:і|та|а)\s+/i, "")
        .replace(/[\s,;:]+$/, "")
        .trim()
    )
    .filter((line) => line.length >= 2)
    .map((line) => line.charAt(0).toUpperCase() + line.slice(1));

  return lines;
}

export interface UseVoiceOptions {
  continuous?: boolean;
  onSegment?: (finalText: string) => void;
  onFullTranscript?: (fullText: string) => void;
}

export function useVoiceRecognition(options: UseVoiceOptions = {}) {
  const { continuous = true, onSegment, onFullTranscript } = options;
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const finalPartsRef = useRef<string[]>([]);
  const onSegmentRef = useRef(onSegment);
  const onFullRef = useRef(onFullTranscript);

  useEffect(() => {
    onSegmentRef.current = onSegment;
    onFullRef.current = onFullTranscript;
  }, [onSegment, onFullTranscript]);

  useEffect(() => {
    setSupported(Boolean(getSpeechRecognitionCtor()));
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
    };
  }, []);

  const stop = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    setListening(false);
    setInterimText("");
  }, []);

  const start = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError(
        "Голосовий ввід не підтримується в цьому браузері. Спробуйте Chrome (Android) або Safari (iPhone)."
      );
      return;
    }

    setError(null);
    setInterimText("");
    finalPartsRef.current = [];

    try {
      recognitionRef.current?.abort();
    } catch {
      // ignore
    }

    const rec = new Ctor();
    rec.lang = "uk-UA";
    rec.continuous = continuous;
    rec.interimResults = true;

    rec.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const text = res[0]?.transcript?.trim() || "";
        if (!text) continue;
        if (res.isFinal) {
          finalPartsRef.current.push(text);
          onSegmentRef.current?.(text);
        } else {
          interim += (interim ? " " : "") + text;
        }
      }
      setInterimText(interim);
      const combined = [...finalPartsRef.current, interim]
        .filter(Boolean)
        .join(". ");
      onFullRef.current?.(combined);
    };

    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        setError("Дозвольте доступ до мікрофона в налаштуваннях браузера.");
      } else if (e.error === "no-speech") {
        setError("Голос не розпізнано — спробуйте ще раз.");
      } else if (e.error !== "aborted") {
        setError(`Помилка мікрофона: ${e.error}`);
      }
      setListening(false);
    };

    rec.onend = () => {
      setListening(false);
      setInterimText("");
    };

    recognitionRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setError("Не вдалося запустити мікрофон.");
      setListening(false);
    }
  }, [continuous]);

  const toggle = useCallback(() => {
    if (listening) {
      stop();
    } else {
      start();
    }
  }, [listening, start, stop]);

  return {
    supported,
    listening,
    interimText,
    error,
    start,
    stop,
    toggle,
  };
}
