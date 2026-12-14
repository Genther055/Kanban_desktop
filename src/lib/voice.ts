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

function isMobileDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod|android/i.test(navigator.userAgent);
}

/**
 * Прибирає дублювання слів/фраз, яке часто видає Android Chrome SpeechRecognition
 * (напр. "порізати порізати папір" або "прибрати місце прибрати місце").
 */
function deduplicateAndroidSpeech(text: string): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return words.join(" ");

  // 1. Прибираємо підряд повторені окремі слова ("папір папір")
  const dedupWords: string[] = [];
  for (const w of words) {
    const prev = dedupWords[dedupWords.length - 1];
    if (!prev || prev.toLowerCase() !== w.toLowerCase()) {
      dedupWords.push(w);
    }
  }

  // 2. Прибираємо повторені 2-4 словесні фрази підряд ("зробити макет зробити макет")
  const result = [...dedupWords];
  for (let phraseLen = 4; phraseLen >= 2; phraseLen--) {
    let i = 0;
    while (i + phraseLen * 2 <= result.length) {
      const a = result
        .slice(i, i + phraseLen)
        .join(" ")
        .toLowerCase();
      const b = result
        .slice(i + phraseLen, i + phraseLen * 2)
        .join(" ")
        .toLowerCase();
      if (a === b) {
        result.splice(i + phraseLen, phraseLen);
      } else {
        i++;
      }
    }
  }

  return result.join(" ");
}

/**
 * Безпечно склеює масив фрагментів від Android/iOS, де наступний фрагмент
 * іноді повторює початок попереднього (cumulative Android Chrome bug).
 */
function mergeCumulativePieces(pieces: string[]): string {
  let acc = "";
  for (const raw of pieces) {
    const piece = raw.trim();
    if (!piece) continue;
    if (!acc) {
      acc = piece;
      continue;
    }
    const accLower = acc.toLowerCase();
    const pieceLower = piece.toLowerCase();

    // Якщо новий фрагмент повністю включає попередній — замінюємо
    if (pieceLower.startsWith(accLower)) {
      acc = piece;
      continue;
    }
    // Якщо попередній вже закінчується цим фрагментом — пропускаємо дубль
    if (accLower.endsWith(pieceLower)) {
      continue;
    }
    acc = `${acc} ${piece}`;
  }
  return deduplicateAndroidSpeech(acc);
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
  let s = deduplicateAndroidSpeech(text);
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
  const cleaned = deduplicateAndroidSpeech(rawText);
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
  /** Викликається, коли зафіксовано завершений фрагмент (без дублів на Android та iOS!) */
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

  // Зберігаємо стан поточної сесії, щоб не дублювати на Android і не губити на iOS
  const sessionCommittedRef = useRef("");
  const sessionLatestRef = useRef("");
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

  const commitIfNew = useCallback((candidate: string) => {
    const clean = deduplicateAndroidSpeech(candidate);
    if (!clean) return;
    const committed = sessionCommittedRef.current;

    if (!committed) {
      sessionCommittedRef.current = clean;
      onCommitRef.current?.(clean);
      return;
    }

    const committedLower = committed.toLowerCase();
    const cleanLower = clean.toLowerCase();

    if (cleanLower === committedLower || committedLower.endsWith(cleanLower)) {
      return;
    }

    if (cleanLower.startsWith(committedLower)) {
      const delta = deduplicateAndroidSpeech(
        clean.slice(committed.length).trim()
      );
      if (delta) {
        sessionCommittedRef.current = clean;
        onCommitRef.current?.(delta);
      }
      return;
    }

    sessionCommittedRef.current = `${committed} ${clean}`.trim();
    onCommitRef.current?.(clean);
  }, []);

  const flushSessionRemainder = useCallback(() => {
    if (sessionLatestRef.current) {
      commitIfNew(sessionLatestRef.current);
    }
    sessionLatestRef.current = "";
    sessionCommittedRef.current = "";
  }, [commitIfNew]);

  const launchSession = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError(
        "Голосовий ввід не підтримується в цьому браузері. Спробуйте Chrome (Android) або Safari (iPhone)."
      );
      wantListeningRef.current = false;
      setListening(false);
      return;
    }

    sessionCommittedRef.current = "";
    sessionLatestRef.current = "";

    const rec = new Ctor();
    rec.lang = "uk-UA";
    // На Android і iOS continuous=false + наш авто-рестарт повністю прибирає дублювання слів!
    rec.continuous = !isMobileDevice();
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onresult = (event) => {
      const finalPieces: string[] = [];
      const interimPieces: string[] = [];

      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        const piece = res[0]?.transcript?.trim() || "";
        if (!piece) continue;
        if (res.isFinal) {
          finalPieces.push(piece);
        } else {
          interimPieces.push(piece);
        }
      }

      const finalMerged = mergeCumulativePieces(finalPieces);
      const fullMerged = mergeCumulativePieces([
        ...finalPieces,
        ...interimPieces,
      ]);
      sessionLatestRef.current = fullMerged;

      // На мобільних (continuous=false) фіксуємо фінальний результат чисто при onend,
      // щоб Android Chrome не дублював проміжні фіналізації; на ПК фіксуємо одразу.
      if (!isMobileDevice() && finalMerged) {
        commitIfNew(finalMerged);
      }

      const committed = sessionCommittedRef.current;
      const preview =
        committed && fullMerged.toLowerCase().startsWith(committed.toLowerCase())
          ? fullMerged.slice(committed.length).trim()
          : fullMerged;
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
        // Тиша — не зупиняємо, якщо запис ще активний
      } else if (e.error !== "aborted") {
        setError(`Помилка мікрофона: ${e.error}`);
      }
    };

    rec.onend = () => {
      flushSessionRemainder();
      setInterimText("");

      if (wantListeningRef.current && keepAlive) {
        restartTimerRef.current = setTimeout(() => {
          if (wantListeningRef.current) {
            launchSession();
          }
        }, 160);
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
      if (wantListeningRef.current) {
        restartTimerRef.current = setTimeout(() => {
          if (wantListeningRef.current) launchSession();
        }, 250);
      }
    }
  }, [commitIfNew, flushSessionRemainder, keepAlive]);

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
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  }, []);

  const start = useCallback(async () => {
    setError(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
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
