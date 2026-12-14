"use client";

import React, { useCallback, useState } from "react";
import {
  Play,
  Check,
  Mic,
  MicOff,
  Sun,
  Plus,
  Send,
  CheckCheck,
  Bell,
  Eye,
  Sparkles,
  ArrowRight,
  Timer,
  Clock,
  CheckCircle2,
} from "lucide-react";
import { DEPARTMENT_MAP, SafeUser } from "@/lib/types";
import { useVoiceRecognition } from "@/lib/voice";

interface OnboardingTourProps {
  user: SafeUser;
  vapidPublicKey: string | null;
  largeMode: boolean;
  onToggleLargeMode: (enabled: boolean) => void;
  onComplete: () => void;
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

export function OnboardingTour({
  user,
  vapidPublicKey,
  largeMode,
  onToggleLargeMode,
  onComplete,
}: OnboardingTourProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);
  const [practiceInput, setPracticeInput] = useState("");
  const [practiceTitle, setPracticeTitle] = useState("");
  const [pushState, setPushState] = useState<"idle" | "done" | "error">("idle");
  const [pushMsg, setPushMsg] = useState<string | null>(null);

  const dept = DEPARTMENT_MAP[user.department];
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

  const voice = useVoiceRecognition({
    keepAlive: true,
    onCommit: handleVoiceCommit,
  });

  function handleCreatePractice(e: React.FormEvent) {
    e.preventDefault();
    const combined = [practiceInput.trim(), voice.interimText.trim()]
      .filter(Boolean)
      .join(" ")
      .trim();
    if (voice.listening) voice.stop();
    if (!combined) return;
    setPracticeTitle(combined);
    setStep(3);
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
        setPushMsg("Дозвіл не надано — можна увімкнути пізніше в Профілі.");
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
        setPushMsg("Сповіщення на цьому телефоні увімкнено!");
      }
    } catch {
      setPushState("error");
      setPushMsg("Не вдалося увімкнути зараз — спробуйте пізніше в Профілі.");
    }
  }

  const totalSteps = 6;
  const progressPct = Math.round((step / totalSteps) * 100);

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-zinc-950/55 backdrop-blur-md p-0 sm:p-4">
      <div className="w-full sm:max-w-md glass-modal rounded-t-3xl sm:rounded-3xl max-h-[94vh] flex flex-col overflow-hidden">
        {/* Top Progress Bar (no close button — unskippable!) */}
        <div className="px-5 pt-5 pb-3 border-b border-zinc-200/70 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-semibold text-zinc-500">
            <span className="inline-flex items-center gap-1.5 text-zinc-900">
              <Sparkles className="w-4 h-4 text-blue-600" />
              Швидке навчання
            </span>
            <span>
              Крок {step} із {totalSteps}
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-zinc-200/80 overflow-hidden">
            <div
              className="h-full rounded-full bg-zinc-900 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Step Content */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {/* STEP 1: Welcome */}
          {step === 1 && (
            <div className="space-y-4 text-center py-2">
              <div className="w-16 h-16 mx-auto rounded-2xl overflow-hidden shadow-md border-2 border-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/icon-192.png"
                  alt="Канбан"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-xl font-bold text-zinc-900">
                  Вітаємо, {user.full_name.split(" ")[0]}!
                </h2>
                <p className="text-sm text-zinc-600 leading-relaxed">
                  Ваш відділ: <b>{dept?.name ?? user.department}</b>.
                  <br />
                  За <b>1 хвилину</b> ми разом потренуємося на пробній задачі —
                  ви самі спробуєте всі кнопки, і далі працювати буде дуже
                  легко!
                </p>
              </div>

              <div className="p-3 rounded-2xl bg-emerald-50/90 border border-emerald-200/80 text-xs text-emerald-900">
                Тренувальна задача <b>не збережеться</b> на реальну дошку —
                сміливо натискайте!
              </div>

              <button
                type="button"
                onClick={() => setStep(2)}
                className="w-full py-3.5 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-lg transition"
              >
                Почати навчання
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* STEP 2: Practice typing or dictating a task */}
          {step === 2 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-zinc-900">
                  1. Створіть пробну задачу
                </h2>
                <p className="text-xs sm:text-sm text-zinc-600 mt-1">
                  Напишіть будь-яку тренувальну задачу нижче <b>або натисніть мікрофон 🎤</b> і продиктуйте її вголос:
                </p>
              </div>

              <form onSubmit={handleCreatePractice} className="space-y-3">
                <div className="flex items-center gap-1.5 bg-white border-2 border-zinc-900 rounded-2xl p-1.5 shadow-sm">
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
                    placeholder="Наприклад: Прибрати робоче місце"
                    autoFocus
                    className="flex-1 bg-transparent px-3 py-2 text-sm sm:text-base text-zinc-900 focus:outline-none min-w-0"
                  />
                  <button
                    type="button"
                    onClick={voice.toggle}
                    className={`p-2.5 rounded-xl transition shrink-0 ${
                      voice.listening
                        ? "bg-rose-600 text-white animate-pulse"
                        : "bg-zinc-100 hover:bg-zinc-200 text-zinc-700"
                    }`}
                    title="Продиктувати голосом"
                  >
                    {voice.listening ? (
                      <MicOff className="w-4 h-4" />
                    ) : (
                      <Mic className="w-4 h-4" />
                    )}
                  </button>
                </div>

                {/* Quick sample chips if user prefers tapping */}
                <div className="flex flex-wrap gap-1.5">
                  <span className="text-[11px] text-zinc-400 w-full">
                    Або натисніть готовий приклад:
                  </span>
                  {[
                    "Прибрати робоче місце",
                    "Перевірити замовлення #100",
                    "Узгодити макет",
                  ].map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => setPracticeInput(sample)}
                      className="px-2.5 py-1 rounded-full bg-white/80 border border-zinc-200 text-xs text-zinc-700 hover:bg-zinc-100 transition"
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
                  className="w-full py-3.5 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-white font-semibold text-sm flex items-center justify-center gap-2 transition disabled:opacity-40"
                >
                  Додати у колонку «Виконати»
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </div>
          )}

          {/* STEP 3: Tap "В роботу" on their real-looking practice card */}
          {step === 3 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-zinc-900">
                  2. Починаєте роботу — тисніть «В роботу»
                </h2>
                <p className="text-xs sm:text-sm text-zinc-600 mt-1">
                  Ось ваша задача з&apos;явилася в колонці <b>Виконати</b>.
                  Натисніть кнопку <b>«▶ В роботу»</b> на картці нижче, щоб
                  перейти далі:
                </p>
              </div>

              <div className="glass-card rounded-2xl p-4 space-y-2.5 border-2 border-zinc-900/15">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-800">
                    {user.full_name}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400">
                    <Clock className="w-3 h-3" />
                    {nowTime}
                  </span>
                </div>
                <div className="text-base font-semibold text-zinc-900">
                  {practiceTitle}
                </div>
                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-3 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-semibold shadow-lg ring-4 ring-blue-500/35 animate-pulse transition"
                >
                  <Play className="w-4 h-4 fill-current" />
                  В роботу (натисніть сюди!)
                </button>
                <div className="px-2.5 py-1.5 rounded-xl bg-zinc-900/5 text-zinc-600 text-[11px] font-medium flex items-center justify-between">
                  <span className="inline-flex items-center gap-1">
                    <Timer className="w-3.5 h-3.5" />
                    Створено &lt; 1 хв тому
                  </span>
                  <span>в черзі</span>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: Tap "Готово" on their practice card */}
          {step === 4 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-zinc-900">
                  3. Закінчили роботу — тисніть «Готово»
                </h2>
                <p className="text-xs sm:text-sm text-zinc-600 mt-1">
                  Чудово! Задача перейшла у <b>В роботі</b> й пішов відлік часу.
                  Коли виконаєте її — натисніть зелену кнопку <b>«✓ Готово»</b>:
                </p>
              </div>

              <div className="glass-card rounded-2xl p-4 space-y-2.5 border-2 border-emerald-500/30">
                <div className="flex items-center justify-between text-xs">
                  <span className="px-2.5 py-0.5 rounded-lg bg-sky-600 text-white text-[11px] font-bold">
                    В роботі
                  </span>
                  <span className="text-[11px] text-zinc-400">
                    Взято в роботу: {nowTime}
                  </span>
                </div>
                <div className="text-base font-semibold text-zinc-900">
                  {practiceTitle}
                </div>
                <button
                  type="button"
                  onClick={() => setStep(5)}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-lg ring-4 ring-emerald-500/35 animate-pulse transition"
                >
                  <Check className="w-4 h-4" />
                  Готово (натисніть сюди!)
                </button>
                <div className="px-2.5 py-1.5 rounded-xl bg-sky-500/10 text-sky-800 text-[11px] font-medium flex items-center justify-between">
                  <span className="inline-flex items-center gap-1">
                    <Timer className="w-3.5 h-3.5" />
                    Активність: 1 хв
                  </span>
                  <span>у роботі</span>
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: Morning Plan + Delegating + Sent Tab */}
          {step === 5 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-emerald-700 font-semibold text-sm bg-emerald-50 p-3 rounded-2xl border border-emerald-200/70">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                Супер! Тепер ще 3 важливі кнопки:
              </div>

              <div className="space-y-2.5 text-xs sm:text-sm text-zinc-700">
                <div className="p-3.5 rounded-2xl bg-white/90 border border-white flex items-start gap-3">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-400/25 text-amber-900 text-xs font-semibold shrink-0">
                    <Sun className="w-3.5 h-3.5 text-amber-600" />
                    План на день
                  </span>
                  <span>
                    Зранку натисніть цю кнопку, щоб внести одразу <b>весь список задач</b> на день (текстом або голосом).
                  </span>
                </div>

                <div className="p-3.5 rounded-2xl bg-white/90 border border-white flex items-start gap-3">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-900 text-white text-xs font-semibold shrink-0">
                    <Plus className="w-3.5 h-3.5" />
                    Створити
                  </span>
                  <span>
                    Щоб <b>дати задачу колезі</b> (навіть з іншого відділу), вказати <b>Дедлайн</b> або <b>Терміново</b>.
                  </span>
                </div>

                <div className="p-3.5 rounded-2xl bg-white/90 border border-white flex items-start gap-3">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-600 text-white text-xs font-semibold shrink-0">
                    <Send className="w-3 h-3" />
                    Від мене
                  </span>
                  <span>
                    Тут видно статус задач, які ви дали іншим, і{" "}
                    <span className="text-sky-600 font-semibold inline-flex items-center gap-0.5">
                      <CheckCheck className="w-3.5 h-3.5" /> дві галочки
                    </span>
                    , коли колега вже побачив задачу.
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setStep(6)}
                className="w-full py-3.5 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-white font-semibold text-sm flex items-center justify-center gap-2 transition"
              >
                Зрозуміло, останній крок
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* STEP 6: Personalize (Large font + Push) & Finish */}
          {step === 6 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-zinc-900">
                  Останній крок — налаштуйте під себе
                </h2>
                <p className="text-xs sm:text-sm text-zinc-600 mt-1">
                  Увімкніть сповіщення, щоб одразу бачити нові задачі на екрані
                  телефону:
                </p>
              </div>

              {/* Push button */}
              <div className="p-3.5 rounded-2xl bg-blue-50/85 border border-blue-200/80 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                      <Bell className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-zinc-900">
                        Сповіщення на телефон
                      </div>
                      <div className="text-[11px] text-zinc-600">
                        Як повідомлення з месенджера
                      </div>
                    </div>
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

              {/* Large Mode toggle */}
              <div className="p-3.5 rounded-2xl bg-white/90 border border-white flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-zinc-900/8 text-zinc-800 flex items-center justify-center shrink-0">
                    <Eye className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-zinc-900">
                      Великий шрифт і кнопки
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      Зручніше читати й натискати
                    </div>
                  </div>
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

              <button
                type="button"
                onClick={onComplete}
                className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-base flex items-center justify-center gap-2 shadow-lg transition"
              >
                <CheckCircle2 className="w-5 h-5" />
                Готово! Перейти до роботи
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
