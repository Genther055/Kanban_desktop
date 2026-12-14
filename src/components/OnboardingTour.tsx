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
  ArrowLeft,
  Timer,
  Clock,
  CheckCircle2,
  History,
  LifeBuoy,
  BookOpen,
  Zap,
  Users,
  Search,
  RefreshCw,
  RotateCcw,
  Pencil,
  User as UserIcon,
  CalendarClock,
  Flame,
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

const TOTAL_STEPS = 8;

export function OnboardingTour({
  user,
  vapidPublicKey,
  largeMode,
  onToggleLargeMode,
  onComplete,
}: OnboardingTourProps) {
  const [step, setStep] = useState<number>(1);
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
    setStep(4);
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
        setPushMsg("Сповіщення на цьому телефоні увімкнено!");
      }
    } catch {
      setPushState("error");
      setPushMsg("Не вдалося увімкнути зараз — спробуйте пізніше в Профілі.");
    }
  }

  const progressPct = Math.round((step / TOTAL_STEPS) * 100);

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-zinc-950/55 backdrop-blur-md p-0 sm:p-4">
      <div className="w-full sm:max-w-md glass-modal rounded-t-3xl sm:rounded-3xl max-h-[94vh] flex flex-col overflow-hidden">
        {/* Top Progress Bar (unskippable!) */}
        <div className="px-5 pt-5 pb-3 border-b border-zinc-200/70 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-semibold text-zinc-500">
            <span className="inline-flex items-center gap-1.5 text-zinc-900">
              <Sparkles className="w-4 h-4 text-blue-600" />
              Навчання роботі в системі
            </span>
            <span>
              Крок {step} із {TOTAL_STEPS}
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
                  Зараз за <b>1–2 хвилини</b> ми пройдемо <b>усі кнопки, колонки та функції</b> додатку й разом потренуємося на пробній задачі.
                </p>
              </div>

              <div className="p-3 rounded-2xl bg-emerald-50/90 border border-emerald-200/80 text-xs text-emerald-900">
                Тренувальна задача <b>не збережеться</b> на реальну дошку —
                сміливо натискайте і не бійтесь нічого зламати!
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

          {/* STEP 2: 3 Columns & Filters */}
          {step === 2 && (
            <div className="space-y-3.5">
              <div>
                <h2 className="text-lg font-bold text-zinc-900">
                  1. Три колонки та фільтри
                </h2>
                <p className="text-xs sm:text-sm text-zinc-600 mt-1">
                  Уся робота ділиться на <b>3 прості колонки</b>:
                </p>
              </div>

              <div className="space-y-2 text-xs sm:text-sm">
                <div className="p-3 rounded-2xl bg-white/90 border border-white flex items-start gap-2.5">
                  <span className="px-2.5 py-0.5 rounded-lg bg-zinc-800 text-white text-xs font-bold shrink-0">
                    Виконати
                  </span>
                  <span className="text-zinc-600">
                    Нові задачі на день і задачі, які вам прислали колеги.
                  </span>
                </div>
                <div className="p-3 rounded-2xl bg-white/90 border border-white flex items-start gap-2.5">
                  <span className="px-2.5 py-0.5 rounded-lg bg-sky-600 text-white text-xs font-bold shrink-0">
                    В роботі
                  </span>
                  <span className="text-zinc-600">
                    Те, що ви робите прямо зараз. Тут іде живий таймер роботи.
                  </span>
                </div>
                <div className="p-3 rounded-2xl bg-white/90 border border-white flex items-start gap-2.5">
                  <span className="px-2.5 py-0.5 rounded-lg bg-emerald-600 text-white text-xs font-bold shrink-0">
                    Готово
                  </span>
                  <span className="text-zinc-600">
                    Завершені задачі — система сама фіксує час початку, кінця та
                    загальний час виконання.
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-white/75 border border-white text-xs text-zinc-600 space-y-1.5">
                <div className="font-semibold text-zinc-800">
                  Зручні фільтри над колонками:
                </div>
                <div>
                  • <b>Усі дні / Сьогодні</b> — показати лише сьогоднішні задачі.
                </div>
                <div>
                  • <b>Тільки мої</b> — сховати чужі задачі відділу й бачити лише
                  свої.
                </div>
                <div className="flex items-center gap-1.5">
                  • <Search className="w-3.5 h-3.5 text-zinc-500" />{" "}
                  <b>Пошук</b> і{" "}
                  <RefreshCw className="w-3.5 h-3.5 text-zinc-500" />{" "}
                  <b>Оновити</b> — знайти замовлення або оновити список вручну.
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-4 py-3 rounded-2xl border border-zinc-300 text-zinc-700 text-sm font-medium"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="flex-1 py-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-white font-semibold text-sm flex items-center justify-center gap-2 transition"
                >
                  Далі: створимо задачу
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: Practice typing or dictating a task + Morning plan explanation */}
          {step === 3 && (
            <div className="space-y-3.5">
              <div>
                <h2 className="text-lg font-bold text-zinc-900">
                  2. Додайте пробну задачу (текстом або 🎤)
                </h2>
                <p className="text-xs sm:text-sm text-zinc-600 mt-1">
                  На головному екрані є 2 способи додати задачі собі:
                </p>
              </div>

              <div className="p-3 rounded-2xl bg-amber-50/85 border border-amber-200/70 text-xs text-amber-950 space-y-1">
                <div>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/30 font-semibold">
                    <Sun className="w-3 h-3 text-amber-700" />
                    План на день
                  </span>{" "}
                  — зранку, щоб внести одразу <b>кілька задач списком</b>.
                </div>
                <div>
                  <b>«+ 1 задача собі...»</b> — швидко додати <b>одну задачу</b>{" "}
                  протягом дня.
                </div>
              </div>

              <form onSubmit={handleCreatePractice} className="space-y-3">
                <div className="text-xs font-medium text-zinc-700">
                  Спробуйте прямо зараз написати або продиктувати 1 пробну задачу:
                </div>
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

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="px-4 py-3 rounded-2xl border border-zinc-300 text-zinc-700 text-sm font-medium"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="submit"
                    disabled={
                      !practiceInput.trim() && !voice.interimText.trim()
                    }
                    className="flex-1 py-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-white font-semibold text-sm flex items-center justify-center gap-2 transition disabled:opacity-40"
                  >
                    Додати у «Виконати»
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* STEP 4: Tap "В роботу" on their practice card */}
          {step === 4 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-zinc-900">
                  3. Починаєте роботу — тисніть «В роботу»
                </h2>
                <p className="text-xs sm:text-sm text-zinc-600 mt-1">
                  Натисніть чорну кнопку <b>«▶ В роботу»</b> на вашій картці
                  нижче.{" "}
                  <span className="text-zinc-500">
                    (Якщо задача у відділі чужа, кнопка називається «Взяти в
                    роботу» — ви можете перехопити її, якщо вільні.)
                  </span>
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
                  onClick={() => setStep(5)}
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

          {/* STEP 5: Tap "Готово" + Return & Edit explanation */}
          {step === 5 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-zinc-900">
                  4. Закінчили — тисніть «Готово»
                </h2>
                <p className="text-xs sm:text-sm text-zinc-600 mt-1">
                  Натисніть зелену кнопку <b>«✓ Готово»</b>. Поруч завжди є{" "}
                  <span className="inline-flex items-center gap-0.5 font-medium text-zinc-700">
                    <RotateCcw className="w-3 h-3" /> Повернути
                  </span>
                  , якщо натиснули випадково. А щоб змінити текст картки —
                  відкрийте її й натисніть{" "}
                  <span className="inline-flex items-center gap-0.5 font-medium text-zinc-700">
                    <Pencil className="w-3 h-3" /> Змінити
                  </span>
                  .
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
                  onClick={() => setStep(6)}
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

          {/* STEP 6: Delegating + Deadline + Urgent + Sent Tab + Checkmarks */}
          {step === 6 && (
            <div className="space-y-3.5">
              <div>
                <h2 className="text-lg font-bold text-zinc-900">
                  5. Як дати задачу колезі та бачити її статус
                </h2>
              </div>

              <div className="space-y-2.5 text-xs sm:text-sm text-zinc-700">
                <div className="p-3.5 rounded-2xl bg-white/90 border border-white space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-900 text-white text-xs font-semibold shrink-0">
                      <Plus className="w-3.5 h-3.5" />
                      Створити задачу
                    </span>
                    <span className="font-semibold text-zinc-900">
                      — кнопка внизу справа
                    </span>
                  </div>
                  <p className="text-xs text-zinc-600">
                    Оберіть працівника з <b>будь-якого відділу</b>, за потреби
                    додайте{" "}
                    <span className="inline-flex items-center gap-0.5 font-semibold text-indigo-700">
                      <CalendarClock className="w-3.5 h-3.5" /> Дедлайн
                    </span>{" "}
                    або{" "}
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">
                      <Flame className="w-3 h-3 fill-current" /> ТЕРМІНОВО
                    </span>
                    . Колезі одразу прийде сповіщення на телефон!
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-white/90 border border-white space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-600 text-white text-xs font-semibold shrink-0">
                      <Send className="w-3 h-3" />
                      Від мене
                    </span>
                    <span className="font-semibold text-zinc-900">
                      — контроль ваших доручень
                    </span>
                  </div>
                  <p className="text-xs text-zinc-600">
                    Навіть якщо колега в іншому відділі, тут видно статус його
                    роботи (<b>Виконати / В роботі / Готово</b>), кнопка{" "}
                    <b>«Змінити»</b> та галочки перегляду:
                  </p>
                  <div className="text-xs text-zinc-600 pt-0.5">
                    • <b>✓ (сіра)</b> — ще не відкривав(ла) дошку
                    <br />•{" "}
                    <span className="text-sky-600 font-semibold inline-flex items-center gap-0.5">
                      <CheckCheck className="w-3.5 h-3.5" /> (дві сині)
                    </span>{" "}
                    — колега вже бачив(ла) задачу!
                  </div>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setStep(5)}
                  className="px-4 py-3 rounded-2xl border border-zinc-300 text-zinc-700 text-sm font-medium"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setStep(7)}
                  className="flex-1 py-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-white font-semibold text-sm flex items-center justify-center gap-2 transition"
                >
                  Далі: усі іконки панелі
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 7: Every icon & utility on the screen explained */}
          {step === 7 && (
            <div className="space-y-3.5">
              <div>
                <h2 className="text-lg font-bold text-zinc-900">
                  6. Що означає кожна іконка на екрані
                </h2>
              </div>

              <div className="space-y-2 text-xs text-zinc-700">
                <div className="p-3 rounded-2xl bg-white/90 border border-white flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-zinc-100 text-zinc-700 flex items-center justify-center shrink-0">
                    <History className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-bold text-zinc-900">
                      Журнал активності (годинник зверху)
                    </div>
                    Історія дій по відділу. Якщо хтось випадково видалив задачу —
                    відкрийте вкладку <b>«Видалені»</b> і натисніть{" "}
                    <b>«Відновити»</b>!
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-white/90 border border-white flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-bold text-zinc-900">
                      Дзвіночок (сповіщення в додатку)
                    </div>
                    Список усіх нових задач, які вам призначили. Натискання
                    одразу відкриває потрібну задачу.
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-white/90 border border-white flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-zinc-900 text-white flex items-center justify-center shrink-0">
                    <LifeBuoy className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-bold text-zinc-900">
                      Технічна підтримка (рятувальне коло)
                    </div>
                    Якщо щось не працює або є побажання — напишіть чи продиктуйте
                    голосом сюди, і вам допоможуть.
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-white/90 border border-white flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                    <Zap className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-bold text-zinc-900">
                      Черга 6.2 · Графік світла
                    </div>
                    Показує, коли вимкнуть або увімкнуть світло. Натисніть на
                    смужку, щоб побачити всі 24 години.
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-white/90 border border-white flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                    <Users className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-bold text-zinc-900">
                      Команда відділу +{" "}
                      <span className="inline-flex items-center gap-0.5 text-blue-700">
                        <BookOpen className="w-3.5 h-3.5" /> Інструкція
                      </span>
                    </div>
                    Іконка людей показує, хто з колег зараз <b>у мережі</b>. А
                    кнопка <b>«Інструкція»</b> завжди поруч, якщо захочете щось
                    згадати!
                  </div>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setStep(6)}
                  className="px-4 py-3 rounded-2xl border border-zinc-300 text-zinc-700 text-sm font-medium"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setStep(8)}
                  className="flex-1 py-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-white font-semibold text-sm flex items-center justify-center gap-2 transition"
                >
                  Останній крок: Сповіщення
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 8: Profile, Push Notifications (and how to re-enable if turned off!), Large Mode */}
          {step === 8 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-zinc-900">
                  7. Сповіщення та Профіль (👤)
                </h2>
                <p className="text-xs sm:text-sm text-zinc-600 mt-1">
                  Увімкніть сповіщення прямо зараз, щоб нові задачі приходили на
                  екран телефону:
                </p>
              </div>

              {/* Push enable card */}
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

              {/* How to re-enable if notifications stop */}
              <div className="p-3 rounded-2xl bg-amber-50/85 border border-amber-200/70 text-xs text-amber-950 flex items-start gap-2">
                <UserIcon className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  <b>Запам&apos;ятайте:</b> якщо сповіщення колись вимкнуться чи
                  перестануть приходити — натисніть іконку <b>Профілю (👤)</b>{" "}
                  зверху справа → <b>«Увімкнути на цьому телефоні»</b> →{" "}
                  <b>«Тест сповіщення»</b>.
                </span>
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
                      Можна вмикати/вимикати в Профілі (👤)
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

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setStep(7)}
                  className="px-4 py-3.5 rounded-2xl border border-zinc-300 text-zinc-700 text-sm font-medium"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onComplete}
                  className="flex-1 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-base flex items-center justify-center gap-2 shadow-lg transition"
                >
                  <CheckCircle2 className="w-5 h-5" />
                  Готово! Почати роботу
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
