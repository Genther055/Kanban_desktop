"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence?: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives?: number;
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

function isIosDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

const GREETING_AND_FILLER_PREFIXES = [
  /^(?:доброго\s+ранку|добрий\s+ранок|добрий\s+день|добрий\s+вечір|привіт|всім\s+привіт|вітаю|алло)[,!.\s]*/i,
  /^(?:ну|отже|значить|короче|дивись|слухай|так)[,!.\s]+/i,
  /^(?:для\s+початку|спочатку|на\s+сьогодні|сьогодні|зранку|зараз)\s+(?:мені\s+)?(?:потрібно|треба|хочу|буду|маю|планую|необхідно)[,:\s]*/i,
  /^(?:мені\s+)?(?:потрібно|треба|хочу|буду|маю|планую|необхідно)\s+(?:сьогодні\s+)?(?:зробити\s+таке|наступне)?[,:\s]*/i,
  /^(?:план\s+на\s+день|мої\s+задачі|задачі\s+на\s+сьогодні)[:,\s]*/i,
];

const IGNORE_ONLY_PHRASES =
  /^(?:доброго\s+ранку|добрий\s+ранок|добрий\s+день|привіт|всім\s+привіт|вітаю|дякую|спасибі|все|це\s+все|на\s+цьому\s+все|поки\s+що\s+все|ось\s+так|яксь\s+так)[.!,\s]*$/i;

function stripSpokenFluff(text: string): string {
  let s = text.trim();
  let prev = "";
  while (s !== prev) {
    prev = s;
    for (const re of GREETING_AND_FILLER_PREFIXES) {
      s = s.replace(re, "").trim();
    }
  }
  return s;
}

/**
 * Розбиває продиктований українською текст на окремі чисті дії-задачі,
 * автоматично прибираючи привітання («Доброго ранку»), вступи («для початку потрібно») та слова-паразити.
 */
export function splitVoiceToTasks(rawText: string): string[] {
  const cleaned = rawText.trim();
  if (!cleaned) return [];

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

  return normalized
    .split("\n")
    .map((line) =>
      stripSpokenFluff(
        line
          .replace(/^[\s,.\-–—:;•\d)]+/, "")
          .replace(/^(?:і|та|а)\s+/i, "")
          .replace(/[\s,;:]+$/, "")
          .trim()
      )
    )
    .filter((line) => line.length >= 3 && !IGNORE_ONLY_PHRASES.test(line))
    .map((line) => line.charAt(0).toUpperCase() + line.slice(1));
}

export interface UseVoiceOptions {
  /** Якщо true — запис автоматично перезапускається після пауз, поки користувач сам не натисне «Стоп» */
  keepAlive?: boolean;
  /** Викликається, коли зафіксовано завершений фрагмент (ніколи не губить interim при зупинці!) */
  onCommit?: (committedText: string) => void;
}

export function useVoiceRecognition(options: UseVoiceOptions = {}) {
  const { keepAlive = true, onCommit } = options;
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const wantListeningRef = useRef(false);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Зберігаємо весь текст поточної сесії розпізнавання, щоб iOS Safari не ковтав слова
  const sessionCommittedLenRef = useRef(0);
  const sessionLatestTextRef = useRef("");
  const onCommitRef = useRef(onCommit);

  useEffect(() => {
    onCommitRef.current = onCommit;
  }, [onCommit]);

  useEffect(() => {
    setSupported(Boolean(getSpeechRecognitionCtor()));
    return () => {
      wantListeningRef.current = false;
      if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
    };
  }, []);

  const flushSessionRemainder = useCallback(() => {
    const full = sessionLatestTextRef.current.trim();
    const already = sessionCommittedLenRef.current;
    if (full.length > already) {
      const remainder = full.slice(already).trim();
      if (remainder) {
        onCommitRef.current?.(remainder);
      }
      sessionCommittedLenRef.current = full.length;
    }
    sessionLatestTextRef.current = "";
    sessionCommittedLenRef.current = 0;
  }, []);

  const launchSession = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError(
        "Голосовий ввід не підтримується в цьому браузері. Спробуйте Safari (iPhone) або Chrome (Android)."
      );
      wantListeningRef.current = false;
      setListening(false);
      return;
    }

    sessionCommittedLenRef.current = 0;
    sessionLatestTextRef.current = "";

    const rec = new Ctor();
    rec.lang = "uk-UA";
    // На iOS Safari continuous=false + наш авто-рестарт працює значно стабільніше й не ковтає слова!
    rec.continuous = !isIosDevice();
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onresult = (event) => {
      let finalJoined = "";
      let interimJoined = "";

      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        const piece = res[0]?.transcript?.trim() || "";
        if (!piece) continue;
        if (res.isFinal) {
          finalJoined += (finalJoined ? " " : "") + piece;
        } else {
          interimJoined += (interimJoined ? " " : "") + piece;
        }
      }

      const fullNow = [finalJoined, interimJoined].filter(Boolean).join(" ").trim();
      sessionLatestTextRef.current = fullNow;

      // Якщо з'явилась нова фіналізована частина — одразу віддаємо її
      if (finalJoined.length > sessionCommittedLenRef.current) {
        const delta = finalJoined.slice(sessionCommittedLenRef.current).trim();
        if (delta) {
          onCommitRef.current?.(delta);
        }
        sessionCommittedLenRef.current = finalJoined.length;
      }

      // Показуємо користувачу поточний незафіксований хвіст у реальному часі
      const preview = fullNow.slice(sessionCommittedLenRef.current).trim();
      setInterimText(preview);
    };

    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        setError("Дозвольте доступ до мікрофона в налаштуваннях браузера.");
        wantListeningRef.current = false;
        setListening(false);
      } else if (e.error === "audio-capture") {
        setError("Мікрофон недоступний або зайнятий іншим додатком.");
        wantListeningRef.current = false;
        setListening(false);
      } else if (e.error === "no-speech") {
        // Тиша — не зупиняємо, якщо користувач ще тримає запис увімкненим
      } else if (e.error !== "aborted") {
        setError(`Помилка мікрофона: ${e.error}`);
      }
    };

    rec.onend = () => {
      // КРИТИЧНО ДЛЯ iPHONE: ніколи не губимо слова, які залишились в interim!
      flushSessionRemainder();
      setInterimText("");

      if (wantListeningRef.current && keepAlive) {
        restartTimerRef.current = setTimeout(() => {
          if (wantListeningRef.current) {
            launchSession();
          }
        }, 120);
      } else {
        wantListeningRef.current = false;
        setListening(false);
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      // Якщо браузер ще завершує попередню сесію — спробуємо через 250мс
      if (wantListeningRef.current) {
        restartTimerRef.current = setTimeout(() => {
          if (wantListeningRef.current) launchSession();
        }, 250);
      }
    }
  }, [flushSessionRemainder, keepAlive]);

  const stop = useCallback(() => {
    wantListeningRef.current = false;
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    // Про всяк випадок дозбираємо залишок, якщо onend не встиг
    flushSessionRemainder();
    setListening(false);
    setInterimText("");
  }, [flushSessionRemainder]);

  const start = useCallback(() => {
    setError(null);
    setInterimText("");
    wantListeningRef.current = true;
    try {
      recognitionRef.current?.abort();
    } catch {
      // ignore
    }
    launchSession();
  }, [launchSession]);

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

export interface AiTranscribeSingleResult {
  title: string;
  description: string;
  priority: "normal" | "urgent";
  assigneeId: string | null;
}

export interface UseAiVoiceOptions {
  mode: "single" | "list";
  onSingleResult?: (res: AiTranscribeSingleResult) => void;
  onListResult?: (tasks: string[]) => void;
}

/**
 * Запис реального аудіо через MediaRecorder (працює на iPhone Safari та Android Chrome)
 * + ШІ-розпізнавання та формулювання задач через Gemini 2.5 Flash.
 */
export function useAiAudioRecorder(options: UseAiVoiceOptions) {
  const { mode, onSingleResult, onListResult } = options;
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  const onSingleRef = useRef(onSingleResult);
  const onListRef = useRef(onListResult);
  useEffect(() => {
    onSingleRef.current = onSingleResult;
    onListRef.current = onListResult;
  }, [onSingleResult, onListResult]);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      try {
        mediaRecorderRef.current?.stop();
      } catch {
        // ignore
      }
      stopStream();
    };
  }, [stopStream]);

  const stop = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  }, []);

  const start = useCallback(async () => {
    setError(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError("Браузер не підтримує запис мікрофона.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/aac",
      ];
      const supportedMime =
        typeof MediaRecorder !== "undefined"
          ? preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || ""
          : "";

      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      recorder.onstop = async () => {
        stopStream();
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || supportedMime || "audio/webm",
        });
        chunksRef.current = [];
        if (blob.size < 200) return;

        setProcessing(true);
        try {
          const form = new FormData();
          form.append("audio", blob, "voice.audio");
          form.append("mode", mode);

          const res = await fetch("/api/voice/transcribe", {
            method: "POST",
            body: form,
          });
          const data = await res.json();
          if (!res.ok) {
            setError(data.error || "Не вдалося розпізнати голос");
          } else if (mode === "list") {
            onListRef.current?.(data.tasks || []);
          } else {
            onSingleRef.current?.({
              title: data.title || "",
              description: data.description || "",
              priority: data.priority === "urgent" ? "urgent" : "normal",
              assigneeId: data.assigneeId || null,
            });
          }
        } catch {
          setError("Помилка передачі аудіо на сервер");
        } finally {
          setProcessing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setError("Дозвольте доступ до мікрофона в налаштуваннях телефону.");
      stopStream();
      setRecording(false);
    }
  }, [mode, stopStream]);

  const toggle = useCallback(() => {
    if (recording) {
      stop();
    } else if (!processing) {
      start();
    }
  }, [recording, processing, start, stop]);

  return {
    recording,
    processing,
    error,
    start,
    stop,
    toggle,
  };
}
