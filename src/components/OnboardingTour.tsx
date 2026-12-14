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
        title: `Вітаємо, ${user.full_name.split(" ")[0]}!`,
        body: [
          `Ваш відділ: ${dept?.name ?? user.department}. Зараз ми пройдемося прямо по реальних кнопках на вашому екрані та детально розберемо кожну функцію.`,
          "Не поспішайте — читайте у зручному темпі, повертайтеся назад кнопкою «←» якщо потрібно. Усе максимально зрозуміло!",
        ],
        tip: "Навчання проходиться один раз, щоб ви впевнено орієнтувалися в системі з першого дня.",
      },
      {
        id: "dept-tabs",
        selectors: ['[data-tour="dept-tabs"]'],
        title: "Ваші відділи та вкладка «Від мене»",
        body: [
          "Тут відображається ваш робочий відділ із кількістю активних задач (адмін бачить усі відділи).",
          "Поруч — синя вкладка «Від мене»: у ній зібрані всі задачі, які ВИ призначили іншим колегам (навіть в інші відділи). Там одразу видно статус (Виконати / В роботі / Готово) і галочки перегляду: ✓ — доставлено, ✓✓ — колега вже побачив задачу.",
        ],
      },
      {
        id: "power-bar",
        selectors: ['[data-tour="power-bar"]'],
        title: "Графік відключень світла (Черга 6.2)",
        body: [
          "Ця смужка автоматично підтягує реальний графік Вінницяобленерго по нашій адресі і показує, чи є зараз світло та через скільки хвилин зміна.",
          "Натисніть на смужку — вона розгорнеться й покаже всі 24 години на сьогодні (і на завтра, щойно з'явиться).",
        ],
      },
      {
        id: "morning-plan",
        selectors: ['[data-tour="morning-plan"]'],
        title: "☀️ План на день (зранку)",
        body: [
          "Кожного ранку натискайте цю жовту кнопку, щоб внести одразу ВЕСЬ список своїх задач на день.",
          "Можна вписати задачі по рядках або натиснути мікрофон 🎤 і продиктувати вголос своїми словами — система сама прибере «доброго ранку / треба» й розіб'є план на окремі задачі. Усі вони одразу потраплять у колонку «Виконати».",
        ],
      },
      {
        id: "quick-add",
        selectors: ['[data-tour="quick-add"]'],
        title: "Швидко додати 1 задачу собі",
        body: [
          "Якщо протягом дня з'явилася одна нова задача особисто для вас — просто впишіть її сюди або натисніть іконку мікрофона 🎤 поруч і відправте.",
          "Це найшвидший спосіб за 5 секунд зафіксувати задачу без відкриття додаткових вікон.",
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
          "Натискайте цю кнопку, коли потрібно створити детальну задачу або делегувати її іншому працівнику (навіть в інший відділ!).",
          "Всередині ви вказуєте: назву (можна голосом 🎤), коментар/деталі, обираєте працівника в «Кому призначити» (відділ підставиться сам), за потреби додаєте Дедлайн (є швидкі кнопки «Сьогодні 17:00» / «Завтра 12:00» або точний час) та позначку «🔥 ТЕРМІНОВО». Колезі миттєво прийде сповіщення на телефон!",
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
          "Усі задачі рухаються зліва направо: почали роботу — тисніть «▶ В роботу» (піде відлік часу); закінчили — тисніть зелену «✓ Готово» (запишеться час виконання).",
          "Якщо у вашому відділі є задача колеги, яку ви можете взяти на себе — тисніть «Взяти в роботу», і виконавцем автоматично станете ви. Натиснули випадково? Кнопка «↩ Повернути» поверне задачу назад.",
          "Натискання на саму картку відкриває її в режимі перегляду (щоб нічого випадково не стерти), а редагування вмикається кнопкою «✏️ Змінити».",
        ],
      },
      {
        id: "practice",
        title: "Спробуйте самі на пробній задачі!",
        body: [
          "Закріпимо на практиці: впишіть (або продиктуйте 🎤) будь-яку пробну задачу, візьміть її в роботу й завершіть. Вона тренувальна й не збережеться на дошці.",
        ],
        interactivePractice: true,
      },
      {
        id: "filters",
        selectors: ['[data-tour="filters"]'],
        title: "Фільтри, Команда в мережі та Інструкція",
        body: [
          "• «Усі дні / Сьогодні» — перемикає між усіма задачами та лише сьогоднішніми.",
          "• «Тільки мої» — показує тільки задачі, призначені особисто вам.",
          "• Іконка людей (👥) — показує, скільки працівників у відділі та хто з них зараз у мережі (зелена крапка) або коли заходив востаннє.",
          "• «Інструкція» — завжди під рукою, якщо захочете перечитати правила або пройти це навчання ще раз. Праворуч — Пошук (🔍) та Оновити (🔄).",
        ],
      },
      {
        id: "activity-log",
        selectors: ['[data-tour="activity-log"]'],
        title: "🕒 Журнал активності та відновлення видалених",
        body: [
          "Тут зберігається історія всіх дій по відділу: хто створив задачу, хто перемістив, хто змінив текст («Було → Стало») і хто видалив.",
          "Найважливіше: якщо хтось випадково видалив задачу — відкрийте в журналі вкладку «Видалені» і натисніть кнопку «↩ Відновити». Задача одразу повернеться на дошку!",
        ],
      },
      {
        id: "notifications",
        selectors: ['[data-tour="notifications"]'],
        title: "🔔 Дзвіночок (сповіщення всередині додатку)",
        body: [
          "Коли колега призначає вам задачу, тут з'являється червона цифра з кількістю нових повідомлень.",
          "Натисніть на дзвіночок і виберіть повідомлення — додаток одразу відкриє саме ту задачу.",
        ],
      },
      {
        id: "support",
        selectors: ['[data-tour="support"]'],
        title: "🛟 Технічна підтримка",
        body: [
          "Якщо щось не працює, не приходять сповіщення або є ідея, як зробити додаток зручнішим — натисніть цю іконку.",
          "Можна написати текстом або надиктувати голосом 🎤 — ваше звернення одразу отримає IT-спеціаліст і підійде допомогти.",
        ],
      },
    ];

    if (isAdmin) {
      list.push(
        {
          id: "admin-analytics",
          selectors: ['[data-tour="admin-analytics"]'],
          title: "📊 Статистика команди (для керівника)",
          body: [
            "У режимі адміністратора ця кнопка показує повну картину по всіх 8 відділах і кожному працівнику за Сьогодні, 7 днів, 30 днів або за весь час.",
            "Видно кількість задач у Черзі, в Роботі, Готово та середній час виконання — зручно оцінювати завантаженість колективу.",
          ],
        },
        {
          id: "admin-panel",
          selectors: ['[data-tour="admin-panel"]'],
          title: "🛡️ Адмін-панель (для керівника)",
          body: [
            "Тут ви керуєте всіма працівниками: створюєте нові акаунти, змінюєте 3-значні коди доступу, копіюєте список кодів для команди.",
            "Також усередині є кнопка «QR додатка» — відкриває готовий плакат із QR-кодом для друку та швидкого встановлення додатку на Android та iPhone.",
          ],
        }
      );
    }

    list.push({
      id: "profile",
      selectors: ['[data-tour="profile"]'],
      title: "👤 Профіль: Сповіщення та Великий шрифт",
      body: [
        "Через іконку Профілю (👤) зверху справа ви завжди можете увімкнути або перевірити Push-сповіщення на телефон та перемкнути «Великий шрифт і кнопки».",
        "Важливо: якщо сповіщення колись вимкнуться чи перестануть приходити — зайдіть у Профіль (👤) → «Увімкнути на цьому телефоні» → «Тест сповіщення».",
      ],
      finalSetup: true,
    });

    return list;
  }, [dept?.name, isAdmin, user.department, user.full_name]);

  const [stepIdx, setStepIdx] = useState(0);
  const currentStep = steps[stepIdx];

  // Live spotlight rect around target element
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

  const voice = useVoiceRecognition({
    keepAlive: true,
    onCommit: handleVoiceCommit,
  });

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
  }, [currentStep.selectors, measureTarget, stepIdx]);

  function handleCreatePractice(e: React.FormEvent) {
    e.preventDefault();
    const combined = [practiceInput.trim(), voice.interimText.trim()]
      .filter(Boolean)
      .join(" ")
      .trim();
    if (voice.listening) voice.stop();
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
        setPushMsg("Сповіщення на цьому телефоні увімкнено!");
      }
    } catch {
      setPushState("error");
      setPushMsg("Не вдалося увімкнути зараз — спробуйте пізніше в Профілі.");
    }
  }

  // Розраховуємо позицію підказки (під підсвіченою кнопкою або над нею, якщо кнопка внизу)
  const cardWidth = Math.min(420, viewport.w - 24);
  let placeAbove = false;
  let cardTop: number | undefined;
  let cardBottom: number | undefined;
  let cardLeft = Math.round((viewport.w - cardWidth) / 2);
  let arrowLeft: number | null = null;

  if (spotRect) {
    const spaceBelow = viewport.h - (spotRect.top + spotRect.height);
    const spaceAbove = spotRect.top;
    placeAbove = spaceBelow < 270 && spaceAbove > spaceBelow;

    if (placeAbove) {
      cardBottom = Math.max(16, viewport.h - spotRect.top + 14);
    } else {
      cardTop = Math.min(
        viewport.h - 240,
        Math.max(16, spotRect.top + spotRect.height + 14)
      );
    }

    const targetCenterX = spotRect.left + spotRect.width / 2;
    cardLeft = Math.max(
      12,
      Math.min(viewport.w - cardWidth - 12, targetCenterX - cardWidth / 2)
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
      {/* Backdrop: either full dim (no target) or real cutout spotlight around target */}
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

      {/* Floating Coachmark Card anchored right to the highlighted button */}
      <div
        className={`fixed transition-all duration-300 glass-modal rounded-3xl shadow-2xl border border-white flex flex-col max-h-[78vh] ${
          !spotRect ? "top-1/2 -translate-y-1/2" : ""
        }`}
        style={{
          width: cardWidth,
          left: cardLeft,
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

        {/* Progress Header (no close button — unskippable on first login!) */}
        <div className="px-5 pt-4 pb-2.5 border-b border-zinc-200/70 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-zinc-500">
            <span className="inline-flex items-center gap-1.5 text-zinc-900">
              <Sparkles className="w-3.5 h-3.5 text-blue-600" />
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

        {/* Scrollable Content */}
        <div className="px-5 py-4 overflow-y-auto space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-zinc-900 leading-snug">
            {currentStep.title}
          </h2>

          <div className="space-y-2 text-xs sm:text-sm text-zinc-700 leading-relaxed">
            {currentStep.body.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>

          {currentStep.tip && (
            <div className="p-3 rounded-2xl bg-emerald-50/90 border border-emerald-200/80 text-xs text-emerald-900">
              {currentStep.tip}
            </div>
          )}

          {/* Hands-on Practice Step */}
          {currentStep.interactivePractice && (
            <div className="pt-1 space-y-3">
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
                      className="flex-1 bg-transparent px-2.5 py-1.5 text-sm text-zinc-900 focus:outline-none min-w-0"
                    />
                    <button
                      type="button"
                      onClick={voice.toggle}
                      className={`p-2 rounded-xl transition shrink-0 ${
                        voice.listening
                          ? "bg-rose-600 text-white animate-pulse"
                          : "bg-zinc-100 hover:bg-zinc-200 text-zinc-700"
                      }`}
                    >
                      {voice.listening ? (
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
                        className="px-2.5 py-1 rounded-full bg-white border border-zinc-200 text-xs text-zinc-700 hover:bg-zinc-100"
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
                    className="w-full py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold disabled:opacity-40"
                  >
                    1. Додати пробну задачу у «Виконати»
                  </button>
                </form>
              )}

              {practicePhase === "todo" && (
                <div className="p-3.5 rounded-2xl bg-white border-2 border-zinc-900/20 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span className="font-semibold text-zinc-800">
                      Колонка «Виконати»
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {nowTime}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-zinc-900">
                    {practiceTitle}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPracticePhase("in_progress")}
                    className="w-full py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold flex items-center justify-center gap-1.5 ring-4 ring-blue-500/30 animate-pulse"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    2. Натисніть «В роботу»
                  </button>
                </div>
              )}

              {practicePhase === "in_progress" && (
                <div className="p-3.5 rounded-2xl bg-white border-2 border-emerald-500/30 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="px-2 py-0.5 rounded-md bg-sky-600 text-white font-bold">
                      В роботі
                    </span>
                    <span className="inline-flex items-center gap-1 text-sky-700 font-medium">
                      <Timer className="w-3 h-3" /> Активність: 1 хв
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-zinc-900">
                    {practiceTitle}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPracticePhase("done")}
                    className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5 ring-4 ring-emerald-500/30 animate-pulse"
                  >
                    <Check className="w-4 h-4" />
                    3. Натисніть «Готово»
                  </button>
                </div>
              )}

              {practicePhase === "done" && (
                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  Чудово! Ви щойно пройшли повний цикл задачі. Тисніть «Далі»!
                </div>
              )}
            </div>
          )}

          {/* Final Step: Push + Large Mode right here */}
          {currentStep.finalSetup && (
            <div className="space-y-2.5 pt-1">
              <div className="p-3 rounded-2xl bg-blue-50/90 border border-blue-200/80 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Bell className="w-4 h-4 text-blue-600 shrink-0" />
                    <span className="text-xs font-semibold text-zinc-900">
                      Сповіщення на телефон
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleEnablePush}
                    disabled={pushState === "done"}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                      pushState === "done"
                        ? "bg-emerald-600 text-white"
                        : "bg-blue-600 hover:bg-blue-700 text-white"
                    }`}
                  >
                    {pushState === "done" ? "Увімкнено ✓" : "Увімкнути"}
                  </button>
                </div>
                {pushMsg && (
                  <div className="text-[11px] text-zinc-700 bg-white/80 px-2.5 py-1.5 rounded-lg">
                    {pushMsg}
                  </div>
                )}
              </div>

              <div className="p-3 rounded-2xl bg-white/90 border border-zinc-200/70 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Eye className="w-4 h-4 text-zinc-700 shrink-0" />
                  <span className="text-xs font-semibold text-zinc-900">
                    Великий шрифт і кнопки
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleLargeMode(!largeMode)}
                  className={`w-11 h-6 rounded-full transition p-0.5 shrink-0 ${
                    largeMode ? "bg-zinc-900" : "bg-zinc-300"
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                      largeMode ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Navigation Footer */}
        <div className="px-5 py-3.5 border-t border-zinc-200/70 flex items-center justify-between gap-2">
          {stepIdx > 0 ? (
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1 px-3.5 py-2.5 rounded-xl border border-zinc-300 text-zinc-700 text-xs font-semibold hover:bg-white/70 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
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
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs sm:text-sm font-semibold transition disabled:opacity-40"
            >
              <span>{stepIdx === 0 ? "Почати екскурсію" : "Далі"}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onComplete}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition"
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
