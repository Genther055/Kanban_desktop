"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Play,
  Check,
  Mic,
  MicOff,
  Bell,
  Eye,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Timer,
  Loader2,
} from "lucide-react";
import { DEPARTMENT_MAP, SafeUser } from "@/lib/types";
import {
  AiTranscribeSingleResult,
  useAiAudioRecorder,
  useVoiceRecognition,
} from "@/lib/voice";

interface OnboardingTourProps {
  user: SafeUser;
  vapidPublicKey: string | null;
  aiVoiceEnabled?: boolean;
  largeMode: boolean;
  onToggleLargeMode: (enabled: boolean) => void;
  onComplete: () => void;
}

interface TourStepDef {
  id: string;
  selectors?: string[];
  title: string;
  body: string[];
  tip?: string;
  interactivePractice?: boolean;
  finalSetup?: boolean;
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

function getFriendlyGreeting(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "Вітаємо!";
  if (parts.length === 1) return `Вітаємо, ${parts[0]}!`;
  const second = parts[1];
  // Якщо друге слово — повне ім'я (не ініціали типу "В.Д.")
  if (second.length >= 2 && !second.includes(".")) {
    return `Вітаємо, ${second}!`;
  }
  return "Вітаємо!";
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function findVisibleTarget(selectors?: string[]): HTMLElement | null {
  if (!selectors || typeof document === "undefined") return null;
  for (const sel of selectors) {
    const el = document.querySelector<HTMLElement>(sel);
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return el;
    }
  }
  return null;
}

export function OnboardingTour({
  user,
  vapidPublicKey,
  aiVoiceEnabled = false,
  largeMode,
  onToggleLargeMode,
  onComplete,
}: OnboardingTourProps) {
  const dept = DEPARTMENT_MAP[user.department];
  const isAdmin = user.role === "admin";

  const steps: TourStepDef[] = useMemo(() => {
    const list: TourStepDef[] = [
      {
        id: "welcome",
        title: getFriendlyGreeting(user.full_name),
        body: [
          `Ваш відділ: ${dept?.name ?? user.department}. Зараз ми пройдемося прямо по реальних кнопках на екрані та спокійно розберемо кожну функцію.`,
          "Читайте у своєму темпі — завжди можна повернутися кнопкою «← Назад».",
        ],
        tip: "Навчання проходиться один раз, щоб ви впевнено користувалися системою з першого дня.",
      },
      {
        id: "dept-tabs",
        selectors: ['[data-tour="dept-tabs"]'],
        title: "Ваші відділи та вкладка «Від мене»",
        body: [
          "Зверху — ваш відділ із кількістю активних задач.",
          "Синя вкладка «Від мене» показує всі задачі, які ВИ дали іншим колегам (навіть в інші відділи): їхній статус і галочки перегляду (✓ — доставлено, ✓✓ — колега вже побачив).",
        ],
      },
      {
        id: "power-bar",
        selectors: ['[data-tour="power-bar"]'],
        title: "⚡ Графік світла (Черга 6.2)",
        body: [
          "Показує, чи є зараз світло за графіком Вінницяобленерго і через скільки хвилин зміна.",
          "Натисніть на смужку — розгорнеться графік на всі 24 години.",
        ],
      },
      {
        id: "morning-plan",
        selectors: ['[data-tour="morning-plan"]'],
        title: "☀️ План на день (зранку)",
        body: [
          "Зранку натискайте цю жовту кнопку, щоб внести одразу ВЕСЬ список задач на день.",
          "Пишіть або диктуйте голосом 🎤 — система сама обріже «доброго ранку / треба» й розіб'є план на окремі задачі в колонці «Виконати».",
        ],
      },
      {
        id: "quick-add",
        selectors: ['[data-tour="quick-add"]'],
        title: "Швидко додати 1 задачу собі",
        body: [
          "Потрібно швидко записати 1 задачу собі протягом дня? Впишіть її сюди або натисніть мікрофон 🎤 поруч і відправте.",
        ],
      },
      {
        id: "create-task",
        selectors: [
          '[data-tour="create-task-mobile"]',
          '[data-tour="create-task-desktop"]',
        ],
        title: "+ Створити задачу (собі або колезі)",
        body: [
          "Натискайте цю кнопку, щоб створити детальну задачу або делегувати її колезі з будь-якого відділу.",
          "Всередині: назва (можна голосом 🎤), коментар, вибір працівника «Кому призначити», Дедлайн (кнопки «Сьогодні 17:00» / «Завтра 12:00» або точний час) і «🔥 ТЕРМІНОВО». Колезі одразу прийде Push на пристрій!",
        ],
      },
      {
        id: "columns",
        selectors: [
          '[data-tour="columns-mobile"]',
          '[data-tour="columns-desktop"]',
        ],
        title: "3 колонки: Виконати → В роботі → Готово",
        body: [
          "Почали роботу — тисніть «▶ В роботу». Закінчили — зелену «✓ Готово». Натиснули випадково — «↩ Повернути».",
          "Чужу вільну задачу у відділі можна перехопити кнопкою «Взяти в роботу». Щоб змінити текст задачі — відкрийте картку й натисніть «✏️ Змінити».",
        ],
      },
      {
        id: "practice",
        title: "Практика: перемістіть задачу по колонках!",
        body: [
          "Спробуйте самі прямо зараз — подивіться, як картка переходить між «Виконати», «В роботі» та «Готово»:",
        ],
        interactivePractice: true,
      },
      {
        id: "filters",
        selectors: ['[data-tour="filters"]'],
        title: "Фільтри, Команда в мережі та Інструкція",
        body: [
          "• «Усі дні / Сьогодні» і «Тільки мої» — швидкий відбір задач.",
          "• Іконка людей (👥) — хто з колег зараз у мережі (зелена крапка) або коли заходив востаннє.",
          "• «Інструкція» — завжди поруч, щоб щось згадати. Праворуч — Пошук (🔍) та Оновити (🔄).",
        ],
      },
      {
        id: "activity-log",
        selectors: ['[data-tour="activity-log"]'],
        title: "🕒 Журнал активності",
        body: [
          "Тут історія всіх дій по відділу: створення, переміщення, зміни тексту та видалення.",
          "Якщо хтось випадково видалив задачу — відкрийте вкладку «Видалені» і натисніть «↩ Відновити»!",
        ],
      },
      {
        id: "notifications",
        selectors: ['[data-tour="notifications"]'],
        title: "🔔 Сповіщення в додатку",
        body: [
          "Червона цифра показує нові задачі, які вам призначили колеги. Натисніть на повідомлення — одразу відкриється потрібна задача.",
        ],
      },
      {
        id: "support",
        selectors: ['[data-tour="support"]'],
        title: "🛟 Технічна підтримка",
        body: [
          "Якщо щось не працює або є ідея, як покращити систему — напишіть або продиктуйте голосом 🎤 сюди, і вам допоможуть.",
        ],
      },
    ];

    if (isAdmin) {
      list.push(
        {
          id: "admin-analytics",
          selectors: ['[data-tour="admin-analytics"]'],
          title: "📊 Статистика команди (адмін)",
          body: [
            "Показує Чергу, Роботу, Готово та середній час виконання по всіх 8 відділах і по кожному працівнику за Сьогодні, 7 або 30 днів.",
          ],
        },
        {
          id: "admin-panel",
          selectors: ['[data-tour="admin-panel"]'],
          title: "🛡️ Адмін-панель (адмін)",
          body: [
            "Керування працівниками, 3-значними кодами доступу, копіювання списку кодів та кнопка «QR додатка» для встановлення на пристрої.",
          ],
        }
      );
    }

    list.push({
      id: "profile",
      selectors: ['[data-tour="profile"]'],
      title: "👤 Профіль: Сповіщення та Великий шрифт",
      body: [
        "Якщо сповіщення колись вимкнуться — зайдіть у Профіль (👤) → «Увімкнути на цьому пристрої» → «Тест сповіщення».",
      ],
      finalSetup: true,
    });

    return list;
  }, [dept?.name, isAdmin, user.department, user.full_name]);

  const [stepIdx, setStepIdx] = useState(0);
  const currentStep = steps[stepIdx];

  const [spotRect, setSpotRect] = useState<SpotlightRect | null>(null);
  const [viewport, setViewport] = useState({ w: 390, h: 800 });

  // Interactive practice sub-state
  const [practicePhase, setPracticePhase] = useState<
    "input" | "todo" | "in_progress" | "done"
  >("input");
  const [practiceInput, setPracticeInput] = useState("");
  const [practiceTitle, setPracticeTitle] = useState("");

  // Push setup state on final step
  const [pushState, setPushState] = useState<"idle" | "done" | "error">("idle");
  const [pushMsg, setPushMsg] = useState<string | null>(null);

  const nowTime = new Date().toLocaleTimeString("uk-UA", {
    hour: "2-digit",
    minute: "2-digit",
  });

  const handleVoiceCommit = useCallback((segment: string) => {
    const clean = segment.trim();
    if (!clean) return;
    const formatted = clean.charAt(0).toUpperCase() + clean.slice(1);
    setPracticeInput((prev) =>
      prev.trim() ? `${prev.trim()} ${clean}` : formatted
    );
  }, []);

  const handleAiPracticeResult = useCallback(
    (res: AiTranscribeSingleResult) => {
      if (res.title) setPracticeInput(res.title);
    },
    []
  );

  const voice = useVoiceRecognition({
    keepAlive: true,
    onCommit: handleVoiceCommit,
  });

  const aiVoice = useAiAudioRecorder({
    mode: "single",
    onSingleResult: handleAiPracticeResult,
  });

  const isPracticeRecording = aiVoiceEnabled
    ? aiVoice.recording
    : voice.listening;
  const isPracticeProcessing = aiVoiceEnabled && aiVoice.processing;

  const measureTarget = useCallback(() => {
    if (typeof window === "undefined") return;
    setViewport({ w: window.innerWidth, h: window.innerHeight });

    const el = findVisibleTarget(currentStep.selectors);
    if (!el) {
      setSpotRect(null);
      return;
    }

    const r = el.getBoundingClientRect();
    const pad = 6;
    setSpotRect({
      top: Math.max(4, r.top - pad),
      left: Math.max(4, r.left - pad),
      width: Math.min(window.innerWidth - 8, r.width + pad * 2),
      height: r.height + pad * 2,
    });
  }, [currentStep.selectors]);

  useEffect(() => {
    const el = findVisibleTarget(currentStep.selectors);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.top < 60 || r.bottom > window.innerHeight - 60) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
    const t1 = setTimeout(measureTarget, 80);
    const t2 = setTimeout(measureTarget, 360);
    window.addEventListener("resize", measureTarget);
    window.addEventListener("scroll", measureTarget, true);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      window.removeEventListener("resize", measureTarget);
      window.removeEventListener("scroll", measureTarget, true);
    };
  }, [currentStep.selectors, measureTarget, stepIdx, largeMode]);

  function handleCreatePractice(e: React.FormEvent) {
    e.preventDefault();
    const combined = [practiceInput.trim(), voice.interimText.trim()]
      .filter(Boolean)
      .join(" ")
      .trim();
    if (voice.listening) voice.stop();
    if (aiVoice.recording) aiVoice.stop();
    if (!combined) return;
    setPracticeTitle(combined);
    setPracticePhase("todo");
  }

  async function handleEnablePush() {
    setPushMsg(null);
    if (
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !vapidPublicKey
    ) {
      setPushState("error");
      setPushMsg(
        "Сповіщення працюють після додавання додатку на екран «Домой»."
      );
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setPushState("error");
        setPushMsg("Дозвіл не надано — можна увімкнути пізніше в Профілі (👤).");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const key = urlBase64ToUint8Array(vapidPublicKey);
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: key.buffer as ArrayBuffer,
        });
      }
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      });
      if (res.ok) {
        setPushState("done");
        setPushMsg("Сповіщення на цьому пристрої увімкнено!");
      }
    } catch {
      setPushState("error");
      setPushMsg("Не вдалося увімкнути зараз — спробуйте пізніше в Профілі.");
    }
  }

  // Жорстко вписуємо картку в межі екрана (навіть у Великому режимі кнопка «Далі» ЗАВЖДИ на екрані!)
  const safeMargin = 12;
  const cardWidth = Math.min(430, viewport.w - safeMargin * 2);
  let placeAbove = false;
  let cardTop: number | undefined;
  let cardBottom: number | undefined;
  let cardMaxHeight = viewport.h - safeMargin * 2;
  let cardLeft = Math.round((viewport.w - cardWidth) / 2);
  let arrowLeft: number | null = null;

  if (spotRect) {
    const spaceBelow = viewport.h - (spotRect.top + spotRect.height) - safeMargin;
    const spaceAbove = spotRect.top - safeMargin;
    placeAbove = spaceBelow < 280 && spaceAbove > spaceBelow;

    if (placeAbove) {
      cardBottom = Math.max(safeMargin, viewport.h - spotRect.top + 12);
      cardMaxHeight = Math.max(220, viewport.h - cardBottom - safeMargin);
    } else {
      cardTop = Math.max(safeMargin, spotRect.top + spotRect.height + 12);
      cardMaxHeight = Math.max(220, viewport.h - cardTop - safeMargin);
    }

    const targetCenterX = spotRect.left + spotRect.width / 2;
    cardLeft = Math.max(
      safeMargin,
      Math.min(viewport.w - cardWidth - safeMargin, targetCenterX - cardWidth / 2)
    );
    arrowLeft = Math.max(
      24,
      Math.min(cardWidth - 24, targetCenterX - cardLeft)
    );
  }

  const progressPct = Math.round(((stepIdx + 1) / steps.length) * 100);
  const canGoNext =
    !currentStep.interactivePractice || practicePhase === "done";

  return (
    <div className="fixed inset-0 z-[70] pointer-events-auto">
      {/* Backdrop: either full dim or real cutout spotlight around target */}
      {spotRect ? (
        <div
          className="fixed rounded-2xl transition-all duration-300 pointer-events-none ring-2 ring-white shadow-[0_0_0_9999px_rgba(15,23,42,0.62)]"
          style={{
            top: spotRect.top,
            left: spotRect.left,
            width: spotRect.width,
            height: spotRect.height,
          }}
        />
      ) : (
        <div className="fixed inset-0 bg-zinc-950/60 backdrop-blur-[3px]" />
      )}

      {/* Floating Coachmark Card — ALWAYS fits viewport height cleanly */}
      <div
        className={`fixed transition-all duration-300 glass-modal rounded-3xl shadow-2xl border border-white flex flex-col ${
          !spotRect ? "top-1/2 -translate-y-1/2" : ""
        }`}
        style={{
          width: cardWidth,
          left: cardLeft,
          maxHeight: cardMaxHeight,
          ...(spotRect
            ? placeAbove
              ? { bottom: cardBottom }
              : { top: cardTop }
            : {}),
        }}
      >
        {/* Pointing Arrow toward the highlighted real button */}
        {spotRect && arrowLeft !== null && (
          <div
            className={`w-3.5 h-3.5 bg-white/95 border-white rotate-45 absolute ${
              placeAbove
                ? "-bottom-1.5 border-r border-b"
                : "-top-1.5 border-l border-t"
            }`}
            style={{ left: arrowLeft - 7 }}
          />
        )}

        {/* Sticky Progress Header */}
        <div className="px-4 sm:px-5 pt-3.5 pb-2.5 border-b border-zinc-200/70 space-y-2 shrink-0">
          <div className="flex items-center justify-between text-xs font-semibold text-zinc-500">
            <span className="inline-flex items-center gap-1.5 text-zinc-900">
              <Sparkles className="w-4 h-4 text-blue-600" />
              Гід по системі
            </span>
            <span>
              {stepIdx + 1} / {steps.length}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-zinc-200/80 overflow-hidden">
            <div
              className="h-full rounded-full bg-zinc-900 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Scrollable Body (larger, crisp, easy-to-read text) */}
        <div className="px-4 sm:px-5 py-3.5 overflow-y-auto flex-1 space-y-3">
          <h2 className="text-lg font-bold text-zinc-900 leading-snug">
            {currentStep.title}
          </h2>

          <div className="space-y-2 text-[15px] text-zinc-700 leading-relaxed">
            {currentStep.body.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>

          {currentStep.tip && (
            <div className="p-3 rounded-2xl bg-emerald-50/90 border border-emerald-200/80 text-sm text-emerald-900">
              {currentStep.tip}
            </div>
          )}

          {/* Interactive Hands-on Practice WITH real 3-column tab transitions! */}
          {currentStep.interactivePractice && (
            <div className="pt-1 space-y-3">
              {/* Live 3-column mini-tabs showing where the task currently lives */}
              {practicePhase !== "input" && (
                <div className="grid grid-cols-3 gap-1 bg-zinc-200/80 p-1 rounded-xl text-xs font-bold">
                  <div
                    className={`py-1.5 px-1 rounded-lg text-center transition ${
                      practicePhase === "todo"
                        ? "bg-white text-zinc-900 shadow-xs"
                        : "text-zinc-500"
                    }`}
                  >
                    Виконати {practicePhase === "todo" ? "(1)" : "(0)"}
                  </div>
                  <div
                    className={`py-1.5 px-1 rounded-lg text-center transition ${
                      practicePhase === "in_progress"
                        ? "bg-sky-600 text-white shadow-xs"
                        : "text-zinc-500"
                    }`}
                  >
                    В роботі {practicePhase === "in_progress" ? "(1)" : "(0)"}
                  </div>
                  <div
                    className={`py-1.5 px-1 rounded-lg text-center transition ${
                      practicePhase === "done"
                        ? "bg-emerald-600 text-white shadow-xs"
                        : "text-zinc-500"
                    }`}
                  >
                    Готово {practicePhase === "done" ? "(1)" : "(0)"}
                  </div>
                </div>
              )}

              {practicePhase === "input" && (
                <form onSubmit={handleCreatePractice} className="space-y-2.5">
                  <div className="flex items-center gap-1.5 bg-white border-2 border-zinc-900 rounded-2xl p-1.5">
                    <input
                      type="text"
                      value={
                        voice.listening && voice.interimText
                          ? practiceInput
                            ? `${practiceInput} ${voice.interimText}`
                            : voice.interimText
                          : practiceInput
                      }
                      onChange={(e) => setPracticeInput(e.target.value)}
                      placeholder="Напишіть або продиктуйте 🎤..."
                      className="flex-1 bg-transparent px-2.5 py-1.5 text-base text-zinc-900 focus:outline-none min-w-0"
                    />
                    <button
                      type="button"
                      disabled={isPracticeProcessing}
                      onClick={() =>
                        aiVoiceEnabled ? aiVoice.toggle() : voice.toggle()
                      }
                      className={`p-2.5 rounded-xl transition shrink-0 ${
                        isPracticeRecording
                          ? "bg-rose-600 text-white animate-pulse"
                          : "bg-zinc-100 hover:bg-zinc-200 text-zinc-700"
                      }`}
                    >
                      {isPracticeProcessing ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : isPracticeRecording ? (
                        <MicOff className="w-4 h-4" />
                      ) : (
                        <Mic className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {[
                      "Прибрати робоче місце",
                      "Перевірити замовлення #100",
                    ].map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => setPracticeInput(sample)}
                        className="px-3 py-1.5 rounded-full bg-white border border-zinc-200 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>

                  <button
                    type="submit"
                    disabled={
                      !practiceInput.trim() && !voice.interimText.trim()
                    }
                    className="w-full py-3 rounded-xl bg-zinc-900 text-white text-sm font-semibold disabled:opacity-40"
                  >
                    1. Додати у «Виконати»
                  </button>
                </form>
              )}

              {practicePhase === "todo" && (
                <div className="p-3.5 rounded-2xl bg-white border-2 border-zinc-900/20 space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-zinc-500">
                    <span className="font-semibold text-zinc-800">
                      Зараз у колонці «Виконати»
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> {nowTime}
                    </span>
                  </div>
                  <div className="text-base font-bold text-zinc-900">
                    {practiceTitle}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPracticePhase("in_progress")}
                    className="w-full py-3 rounded-xl bg-zinc-900 text-white text-sm font-semibold flex items-center justify-center gap-1.5 ring-4 ring-blue-500/30 animate-pulse"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    2. Натисніть «В роботу»
                  </button>
                </div>
              )}

              {practicePhase === "in_progress" && (
                <div className="p-3.5 rounded-2xl bg-white border-2 border-sky-500/40 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="px-2.5 py-0.5 rounded-lg bg-sky-600 text-white font-bold">
                      В роботі
                    </span>
                    <span className="inline-flex items-center gap-1 text-sky-700 font-semibold">
                      <Timer className="w-3.5 h-3.5" /> Активність: 1 хв
                    </span>
                  </div>
                  <div className="text-base font-bold text-zinc-900">
                    {practiceTitle}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPracticePhase("done")}
                    className="w-full py-3 rounded-xl bg-emerald-600 text-white text-sm font-semibold flex items-center justify-center gap-1.5 ring-4 ring-emerald-500/30 animate-pulse"
                  >
                    <Check className="w-4 h-4" />
                    3. Натисніть «Готово»
                  </button>
                </div>
              )}

              {practicePhase === "done" && (
                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-center gap-2.5 font-semibold">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  <span>
                    Супер! Картка перейшла у «Готово». Тисніть «Далі»!
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Final Step: Push + Large Mode */}
          {currentStep.finalSetup && (
            <div className="space-y-2.5 pt-1">
              <div className="p-3 rounded-2xl bg-blue-50/90 border border-blue-200/80 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Bell className="w-4 h-4 text-blue-600 shrink-0" />
                    <span className="text-sm font-semibold text-zinc-900">
                      Сповіщення на пристрій
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleEnablePush}
                    disabled={pushState === "done"}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition shrink-0 ${
                      pushState === "done"
                        ? "bg-emerald-600 text-white"
                        : "bg-blue-600 hover:bg-blue-700 text-white"
                    }`}
                  >
                    {pushState === "done" ? "Увімкнено ✓" : "Увімкнути"}
                  </button>
                </div>
                {pushMsg && (
                  <div className="text-xs text-zinc-700 bg-white/80 px-2.5 py-1.5 rounded-lg">
                    {pushMsg}
                  </div>
                )}
              </div>

              <div className="p-3 rounded-2xl bg-white/90 border border-zinc-200/70 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Eye className="w-4 h-4 text-zinc-700 shrink-0" />
                  <span className="text-sm font-semibold text-zinc-900">
                    Великий шрифт і кнопки
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleLargeMode(!largeMode)}
                  className={`w-12 h-7 rounded-full transition p-0.5 shrink-0 ${
                    largeMode ? "bg-zinc-900" : "bg-zinc-300"
                  }`}
                >
                  <div
                    className={`w-6 h-6 rounded-full bg-white shadow-xs transition-transform ${
                      largeMode ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Navigation Footer — ALWAYS visible on screen! */}
        <div className="px-4 sm:px-5 py-3 border-t border-zinc-200/70 flex items-center justify-between gap-2 shrink-0 bg-white/50 rounded-b-3xl">
          {stepIdx > 0 ? (
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1 px-3.5 py-2.5 rounded-xl border border-zinc-300 text-zinc-700 text-sm font-semibold hover:bg-white/70 transition"
            >
              <ArrowLeft className="w-4 h-4" />
              Назад
            </button>
          ) : (
            <div />
          )}

          {stepIdx < steps.length - 1 ? (
            <button
              type="button"
              disabled={!canGoNext}
              onClick={() => setStepIdx((i) => i + 1)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-semibold transition disabled:opacity-40"
            >
              <span>{stepIdx === 0 ? "Почати екскурсію" : "Далі"}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onComplete}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition"
            >
              <CheckCircle2 className="w-4 h-4" />
              Готово! Почати роботу
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
