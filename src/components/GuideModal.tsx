"use client";

import React from "react";
import {
  X,
  BookOpen,
  Sun,
  Play,
  Check,
  RotateCcw,
  Plus,
  Mic,
  Send,
  CheckCheck,
  Bell,
  Zap,
  Users,
  History,
  Eye,
  LifeBuoy,
  Pencil,
  ShieldCheck,
} from "lucide-react";

interface GuideModalProps {
  onClose: () => void;
  onOpenSupport: () => void;
  onStartOnboarding: () => void;
}

export function GuideModal({
  onClose,
  onOpenSupport,
  onStartOnboarding,
}: GuideModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/35 backdrop-blur-md p-0 sm:p-4">
      <div className="w-full sm:max-w-xl glass-modal rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-zinc-900 text-white flex items-center justify-center">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-zinc-900">
                Як користуватися додатком
              </h2>
              <p className="text-xs text-zinc-500">
                Проста покрокова інструкція для всіх
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-zinc-400 hover:text-zinc-700 hover:bg-white/70"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 space-y-3.5 overflow-y-auto flex-1 text-sm text-zinc-700 leading-relaxed">
          {/* Calm reassurance */}
          <div className="p-4 rounded-2xl bg-emerald-50/90 border border-emerald-200/80 text-emerald-950 flex items-start gap-3">
            <ShieldCheck className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm">
              <div className="font-bold mb-0.5">
                Не бійтеся натискати — тут нічого не зламається!
              </div>
              Будь-яку задачу можна повернути назад, а видалену — відновити.
              Додаток працює дуже просто: <b>3 кроки щодня</b>.
            </div>
          </div>

          {/* STEP 1 */}
          <div className="p-4 rounded-2xl bg-white/90 border border-white space-y-2.5">
            <div className="text-sm font-bold text-zinc-900">
              Крок 1. Зранку внесіть свій список задач на день
            </div>
            <p className="text-xs sm:text-sm text-zinc-600">
              Натисніть зверху жовту кнопку{" "}
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/25 border border-amber-500/30 text-amber-900 text-xs font-semibold align-middle">
                <Sun className="w-3 h-3 text-amber-600" />
                План на день
              </span>
            </p>
            <div className="text-xs sm:text-sm text-zinc-600 space-y-1.5 pl-3 border-l-2 border-amber-300">
              <div>
                • Можна <b>написати</b> задачі по рядках, або натиснути{" "}
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-zinc-900 text-white text-[11px] font-semibold align-middle">
                  <Mic className="w-3 h-3" />
                  Продиктувати голосом
                </span>{" "}
                і просто сказати вголос:
                <div className="mt-1 italic text-zinc-500">
                  «Прибрати робоче місце, потім запустити тираж, далі запакувати
                  замовлення»
                </div>
              </div>
              <div>
                • Натисніть <b>«Внести в “Виконати”»</b> — усі задачі одразу
                з&apos;являться у колонці <b>Виконати</b>.
              </div>
            </div>
          </div>

          {/* STEP 2 */}
          <div className="p-4 rounded-2xl bg-white/90 border border-white space-y-2.5">
            <div className="text-sm font-bold text-zinc-900">
              Крок 2. Почали роботу → Закінчили роботу
            </div>
            <p className="text-xs sm:text-sm text-zinc-600">
              На екрані є 3 вкладки: <b>Виконати</b> → <b>В роботі</b> →{" "}
              <b>Готово</b>.
            </p>
            <div className="space-y-2 text-xs sm:text-sm text-zinc-600">
              <div className="flex items-start gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-900 text-white text-[11px] font-semibold shrink-0">
                  <Play className="w-3 h-3 fill-current" />В роботу
                </span>
                <span>
                  — натискайте, коли <b>починаєте</b> робити задачу. Піде відлік
                  часу роботи.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold shrink-0">
                  <Check className="w-3.5 h-3.5" />
                  Готово
                </span>
                <span>
                  — натискайте, коли <b>закінчили</b>. Додаток сам запише,
                  скільки часу тривала робота.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-zinc-300 text-zinc-700 text-[11px] font-semibold shrink-0">
                  <RotateCcw className="w-3 h-3" />
                  Повернути
                </span>
                <span>
                  — якщо натиснули випадково, просто поверніть задачу назад.
                </span>
              </div>
              <div className="text-xs text-zinc-500 pt-1">
                <b>Порада:</b> якщо бачите у своєму відділі задачу колеги, яку
                можете зробити ви — сміливо тисніть <b>«Взяти в роботу»</b>, і
                виконавцем станете ви.
              </div>
            </div>
          </div>

          {/* STEP 3 */}
          <div className="p-4 rounded-2xl bg-white/90 border border-white space-y-2.5">
            <div className="text-sm font-bold text-zinc-900">
              Крок 3. Як додати 1 задачу собі або дати задачу колезі
            </div>
            <div className="space-y-2 text-xs sm:text-sm text-zinc-600">
              <div>
                <b>Швидко 1 задачу собі:</b> напишіть у верхньому рядку{" "}
                <span className="px-2 py-0.5 rounded-lg bg-zinc-100 border border-zinc-200 text-xs font-medium text-zinc-700">
                  + 1 задача собі...
                </span>{" "}
                (або натисніть мікрофон <Mic className="w-3.5 h-3.5 inline" />)
                та кнопку відправки.
              </div>
              <div>
                <b>Дати задачу колезі (навіть з іншого відділу):</b> натисніть
                чорну кнопку внизу{" "}
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-zinc-900 text-white text-[11px] font-semibold align-middle">
                  <Plus className="w-3 h-3" />
                  Створити задачу
                </span>
                , вкажіть що зробити, оберіть працівника у полі{" "}
                <b>«Кому призначити»</b> (за бажанням додайте <b>Дедлайн</b> або{" "}
                <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">
                  ТЕРМІНОВО
                </span>
                ) → натисніть <b>«Створити»</b>. Колезі одразу прийде сповіщення
                на пристрій!
              </div>
            </div>
          </div>

          {/* STEP 4: Sent & Edit */}
          <div className="p-4 rounded-2xl bg-white/90 border border-white space-y-2">
            <div className="text-sm font-bold text-zinc-900 flex items-center gap-2">
              <Send className="w-4 h-4 text-blue-600" />
              Де бачити задачі, які ви дали іншим?
            </div>
            <p className="text-xs sm:text-sm text-zinc-600">
              Натисніть синю вкладку{" "}
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-600 text-white text-[11px] font-semibold align-middle">
                <Send className="w-3 h-3" />
                Від мене
              </span>{" "}
              зверху. Там видно:
            </p>
            <ul className="text-xs sm:text-sm text-zinc-600 space-y-1 list-disc pl-4">
              <li>
                На якому етапі зараз ваша задача (<b>Виконати</b> /{" "}
                <b>В роботі</b> / <b>Готово</b>).
              </li>
              <li>
                <b>✓ (одна сіра галочка)</b> — колега ще не відкривав(ла) дошку.
              </li>
              <li>
                <span className="text-sky-600 font-semibold inline-flex items-center gap-0.5">
                  <CheckCheck className="w-3.5 h-3.5" /> (дві сині галочки)
                </span>{" "}
                — колега вже бачив(ла) задачу.
              </li>
              <li>
                Щоб підправити текст будь-якої задачі — відкрийте її та
                натисніть{" "}
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-zinc-900 text-white text-[11px] font-semibold align-middle">
                  <Pencil className="w-3 h-3" />
                  Змінити
                </span>
                .
              </li>
            </ul>
          </div>

          {/* STEP 5: Useful icons */}
          <div className="p-4 rounded-2xl bg-white/90 border border-white space-y-2">
            <div className="text-sm font-bold text-zinc-900">
              Що означають інші кнопки на екрані
            </div>
            <div className="space-y-2 text-xs sm:text-sm text-zinc-600">
              <div className="flex items-start gap-2">
                <Bell className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <span>
                  <b>Дзвіночок і Профіль (👤)</b> — у Профілі можна{" "}
                  <b>увімкнути сповіщення на пристрій</b> і увімкнути{" "}
                  <b className="inline-flex items-center gap-0.5">
                    <Eye className="w-3.5 h-3.5" /> Великий шрифт
                  </b>{" "}
                  (якщо дрібно читати).
                </span>
              </div>
              <div className="flex items-start gap-2">
                <Zap className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <span>
                  <b>Черга 6.2</b> — актуальний графік відключень світла.
                  Натисніть на смужку, щоб побачити всі 24 години.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <Users className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  <b>Іконка людей</b> — показує, хто з вашого відділу зараз у
                  мережі (зелена крапка) або коли заходив востаннє.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <History className="w-4 h-4 text-zinc-600 shrink-0 mt-0.5" />
                <span>
                  <b>Годинник (Журнал)</b> — історія дій. Якщо випадково
                  видалили задачу — відкрийте «Видалені» і натисніть{" "}
                  <b>«Відновити»</b>.
                </span>
              </div>
            </div>
          </div>

          {/* Replay Interactive Onboarding + Support buttons */}
          <div className="space-y-2 pt-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onStartOnboarding();
              }}
              className="w-full py-3 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-sm transition"
            >
              <Play className="w-4 h-4 fill-current" />
              Пройти інтерактивне тренування (1 хв)
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSupport();
              }}
              className="w-full py-3 px-4 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-sm transition"
            >
              <LifeBuoy className="w-4 h-4" />
              Є питання? Написати в техпідтримку
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
