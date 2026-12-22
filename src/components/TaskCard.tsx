"use client";

import React, { useState } from "react";
import {
  Clock,
  Play,
  Pause,
  Check,
  CheckCheck,
  RotateCcw,
  Flame,
  Timer,
  ArrowRightLeft,
  CalendarClock,
} from "lucide-react";
import { DEPARTMENT_MAP, TaskStatus, TaskWithUsers } from "@/lib/types";
import {
  formatDuration,
  formatMsDuration,
  formatTimeShort,
  getNetWorkMs,
} from "@/lib/time";

interface TaskCardProps {
  task: TaskWithUsers;
  currentUserId: string;
  onMove: (taskId: string, newStatus: TaskStatus) => void;
  onPauseAction?: (
    taskId: string,
    action: "pause" | "resume" | "adjust_resume",
    resumedAtIso?: string
  ) => void;
  onOpen: (task: TaskWithUsers) => void;
  onDragStart?: (e: React.DragEvent, taskId: string) => void;
}

function toLocalDateTimeInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function TaskCard({
  task,
  currentUserId,
  onMove,
  onPauseAction,
  onOpen,
  onDragStart,
}: TaskCardProps) {
  const isMine =
    task.assigned_to === currentUserId ||
    Boolean(task.assignee_ids?.includes(currentUserId));
  const displayAssignees =
    task.assignee_names && task.assignee_names.length > 1
      ? task.assignee_names.join(", ")
      : task.assignee_name;
  const isAssignedByOther = task.created_by !== task.assigned_to;
  const creatorDept = DEPARTMENT_MAP[task.creator_department];
  const isPaused = task.status === "in_progress" && Boolean(task.paused_at);
  const pausedTotalMs = task.paused_total_ms || 0;
  const netWorkLabel = formatMsDuration(getNetWorkMs(task));

  const [resumePickerMode, setResumePickerMode] = useState<
    null | "resume" | "adjust_resume"
  >(null);
  const [customResumeInput, setCustomResumeInput] = useState("");

  function openResumePicker(mode: "resume" | "adjust_resume") {
    const baseIso =
      mode === "adjust_resume" && task.last_resumed_at
        ? task.last_resumed_at
        : new Date().toISOString();
    setCustomResumeInput(toLocalDateTimeInput(new Date(baseIso)));
    setResumePickerMode((prev) => (prev === mode ? null : mode));
  }

  function applyQuickMinutesAgo(minsAgo: number) {
    const minMs = task.paused_at
      ? new Date(task.paused_at).getTime()
      : task.last_paused_at
        ? new Date(task.last_paused_at).getTime()
        : Date.now() - minsAgo * 60_000;
    const targetMs = Math.max(minMs, Date.now() - minsAgo * 60_000);
    setCustomResumeInput(toLocalDateTimeInput(new Date(targetMs)));
  }

  function confirmCustomResume() {
    if (!resumePickerMode || !customResumeInput) return;
    const parsed = new Date(customResumeInput);
    if (Number.isNaN(parsed.getTime())) return;
    onPauseAction?.(task.id, resumePickerMode, parsed.toISOString());
    setResumePickerMode(null);
  }

  const pauseSuffix =
    pausedTotalMs >= 60_000 ? ` · пауза ${formatMsDuration(pausedTotalMs)}` : "";

  const activityLabel =
    task.status === "in_progress"
      ? isPaused
        ? `На паузі · в роботі ${netWorkLabel}`
        : `Активність: ${netWorkLabel}${pauseSuffix}`
      : task.status === "done"
        ? `Час виконання: ${netWorkLabel}${pauseSuffix}`
        : `Створено ${formatDuration(task.created_at)} тому`;

  const activityTone =
    task.status === "in_progress"
      ? isPaused
        ? "bg-amber-500/15 text-amber-900"
        : "bg-sky-500/10 text-sky-800"
      : task.status === "done"
        ? "bg-emerald-500/10 text-emerald-800"
        : "bg-zinc-900/5 text-zinc-600";

  const dueInfo = (() => {
    if (!task.due_at) return null;
    const dueMs = new Date(task.due_at).getTime();
    const diffMs = dueMs - Date.now();
    const formatted = formatTimeShort(task.due_at);
    if (task.status === "done") {
      return {
        label: `Дедлайн: ${formatted}`,
        cls: "bg-zinc-900/5 text-zinc-500",
      };
    }
    if (diffMs < 0) {
      return {
        label: `Прострочено · ${formatted}`,
        cls: "bg-rose-500/15 text-rose-700 font-semibold",
      };
    }
    if (diffMs <= 3 * 3600_000) {
      return {
        label: `До ${formatted}`,
        cls: "bg-amber-500/15 text-amber-800 font-semibold",
      };
    }
    return {
      label: `До ${formatted}`,
      cls: "bg-indigo-500/10 text-indigo-800 font-medium",
    };
  })();

  return (
    <div
      draggable
      onDragStart={(e) => onDragStart?.(e, task.id)}
      onClick={() => onOpen(task)}
      className={`glass-card rounded-2xl p-4 transition cursor-pointer select-none ${
        task.priority === "urgent" ? "ring-1 ring-rose-400/60" : ""
      }`}
    >
      {/* Top meta line: priority / mine + created time */}
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          {task.priority === "urgent" && (
            <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-lg bg-rose-600 text-white shadow-2xs">
              <Flame className="w-3.5 h-3.5 fill-current" />
              ТЕРМІНОВО
            </span>
          )}
          {task.chain && task.chain.steps.length > 0 && (
            <span className="inline-flex items-center text-[11px] font-bold px-2 py-0.5 rounded-lg bg-indigo-100 text-indigo-800">
              Крок {Math.min(task.chain.current_index + 1, task.chain.steps.length)}/{task.chain.steps.length}
            </span>
          )}
          {isPaused && (
            <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-lg bg-amber-400 text-amber-950">
              <Pause className="w-3 h-3 fill-current" />
              Пауза з {formatTimeShort(task.paused_at || null)}
            </span>
          )}
          <span className="text-xs font-medium text-zinc-700 truncate max-w-[220px]" title={displayAssignees}>
            {displayAssignees}
          </span>
        </div>
        <span
          className="inline-flex items-center gap-1 text-[11px] text-zinc-400 shrink-0"
          title="Час створення задачі"
        >
          <Clock className="w-3 h-3" />
          {formatTimeShort(task.created_at)}
        </span>
      </div>

      {/* Title & description */}
      <h3 className="text-[15px] font-semibold text-zinc-900 leading-snug break-words">
        {task.title}
      </h3>
      {task.description && (
        <p className="text-xs text-zinc-500 mt-1 line-clamp-2 leading-relaxed">
          {task.description}
        </p>
      )}

      {dueInfo && (
        <div className="mt-2">
          <span
            className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full ${dueInfo.cls}`}
          >
            <CalendarClock className="w-3 h-3 shrink-0" />
            {dueInfo.label}
          </span>
        </div>
      )}

      {/* Author note + read receipt (✓ / ✓✓) for tasks assigned by others */}
      <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-zinc-400">
        <span className="truncate">
          Створив(ла):{" "}
          <span
            className={isAssignedByOther ? "text-zinc-600 font-medium" : ""}
          >
            {task.creator_name}
          </span>
          {isAssignedByOther && creatorDept
            ? ` · ${creatorDept.shortName}`
            : ""}
        </span>

        {isAssignedByOther && (
          <span
            className={`inline-flex items-center gap-0.5 shrink-0 ${
              task.seen_at
                ? "text-sky-600 font-medium"
                : "text-zinc-400"
            }`}
            title={
              task.seen_at
                ? `Виконавець переглянув(ла): ${formatTimeShort(task.seen_at)}`
                : "Доставлено · ще не переглянуто виконавцем"
            }
          >
            {task.seen_at ? (
              <>
                <CheckCheck className="w-3.5 h-3.5" />
                <span className="text-[10px]">
                  {formatTimeShort(task.seen_at)}
                </span>
              </>
            ) : (
              <Check className="w-3.5 h-3.5" />
            )}
          </span>
        )}
      </div>

      {/* Tactile action button */}
      <div
        className="mt-3.5 flex items-center gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        {task.status === "todo" && (
          <button
            type="button"
            onClick={() => onMove(task.id, "in_progress")}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 active:scale-[0.98] text-white text-xs font-medium transition shadow-sm shadow-zinc-900/15"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            {isMine ? "В роботу" : "Взяти в роботу"}
          </button>
        )}

        {task.status === "in_progress" && !isPaused && (
          <>
            <button
              type="button"
              onClick={() => onMove(task.id, "todo")}
              title="Повернути у Виконати"
              className="p-2.5 rounded-xl bg-white/80 hover:bg-white border border-zinc-200/70 text-zinc-600 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            {onPauseAction && (
              <button
                type="button"
                onClick={() => onPauseAction(task.id, "pause")}
                title="Поставити виконання на паузу"
                className="inline-flex items-center justify-center gap-1 py-2.5 px-3 rounded-xl bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-950 text-xs font-semibold transition"
              >
                <Pause className="w-3.5 h-3.5 fill-current" />
                Пауза
              </button>
            )}
            <button
              type="button"
              onClick={() => onMove(task.id, "done")}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white text-xs font-medium transition shadow-sm shadow-emerald-600/20"
            >
              <Check className="w-4 h-4" />
              Готово
            </button>
          </>
        )}

        {task.status === "in_progress" && isPaused && (
          <>
            <button
              type="button"
              onClick={() => onPauseAction?.(task.id, "resume")}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-700 active:scale-[0.98] text-white text-xs font-semibold transition shadow-sm"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Продовжити
            </button>
            <button
              type="button"
              onClick={() => openResumePicker("resume")}
              title="Вказати час, коли фактично продовжили роботу"
              className="inline-flex items-center justify-center gap-1 py-2.5 px-2.5 rounded-xl bg-white hover:bg-zinc-50 border border-zinc-300 text-zinc-800 text-xs font-medium transition"
            >
              <Clock className="w-3.5 h-3.5 text-sky-600" />
              Час
            </button>
            <button
              type="button"
              onClick={() => onMove(task.id, "done")}
              title="Завершити задачу"
              className="p-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white transition"
            >
              <Check className="w-4 h-4" />
            </button>
          </>
        )}

        {task.status === "done" && (
          <button
            type="button"
            onClick={() => onMove(task.id, "in_progress")}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-white/75 hover:bg-white border border-zinc-200/70 text-zinc-700 text-xs font-medium transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Повернути в роботу
          </button>
        )}
      </div>

      {/* Inline picker when user forgot to press Resume on time */}
      {resumePickerMode && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mt-2.5 p-2.5 rounded-xl bg-sky-50 border border-sky-200 space-y-2"
        >
          <div className="text-[11px] font-semibold text-sky-950">
            Коли фактично продовжили роботу над задачею?
          </div>
          <div className="flex flex-wrap gap-1">
            {[
              [15, "15 хв тому"],
              [30, "30 хв тому"],
              [60, "1 год тому"],
            ].map(([mins, label]) => (
              <button
                key={String(mins)}
                type="button"
                onClick={() => applyQuickMinutesAgo(Number(mins))}
                className="px-2 py-1 rounded-lg bg-white border border-sky-200 hover:bg-sky-100 text-[11px] font-medium text-sky-900"
              >
                {label}
              </button>
            ))}
          </div>
          <input
            type="datetime-local"
            value={customResumeInput}
            onChange={(e) => setCustomResumeInput(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-sky-300 text-xs text-zinc-900"
          />
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setResumePickerMode(null)}
              className="px-2.5 py-1 rounded-lg bg-white border border-zinc-300 text-[11px] font-medium text-zinc-700"
            >
              Скасувати
            </button>
            <button
              type="button"
              onClick={confirmCustomResume}
              className="px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold"
            >
              Підтвердити
            </button>
          </div>
        </div>
      )}

      {/* Bottom time & activity strip */}
      <div className="mt-3 pt-2.5 border-t border-zinc-900/5 space-y-1.5">
        {task.status === "in_progress" && task.started_at && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
            <span className="inline-flex items-center gap-1.5">
              <ArrowRightLeft className="w-3 h-3 text-zinc-400 shrink-0" />
              <span>
                Взято в роботу:{" "}
                <strong className="font-medium text-zinc-700">
                  {formatTimeShort(task.started_at)}
                </strong>
              </span>
            </span>

            {!isPaused &&
              task.last_paused_at &&
              task.last_resumed_at &&
              onPauseAction && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openResumePicker("adjust_resume");
                  }}
                  className="text-[11px] font-medium text-sky-700 hover:text-sky-900 underline underline-offset-2"
                >
                  Змінити час продовження
                </button>
              )}
          </div>
        )}

        {task.status === "done" && (
          <div className="space-y-0.5 text-[11px] text-zinc-500 px-0.5">
            <div className="flex items-center justify-between gap-2">
              <span>Задачу створено</span>
              <strong className="font-medium text-zinc-700">
                {formatTimeShort(task.created_at)}
              </strong>
            </div>
            {task.started_at && (
              <div className="flex items-center justify-between gap-2">
                <span>Взято в роботу</span>
                <strong className="font-medium text-zinc-700">
                  {formatTimeShort(task.started_at)}
                </strong>
              </div>
            )}
            {task.completed_at && (
              <div className="flex items-center justify-between gap-2">
                <span>Задача готова</span>
                <strong className="font-medium text-emerald-700">
                  {formatTimeShort(task.completed_at)}
                </strong>
              </div>
            )}
          </div>
        )}

        <div
          className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[11px] font-medium ${activityTone}`}
        >
          <span className="inline-flex items-center gap-1.5">
            <Timer className="w-3.5 h-3.5 shrink-0" />
            {activityLabel}
          </span>
          <span className="text-[10px] opacity-70">
            {task.status === "in_progress"
              ? isPaused
                ? "на паузі"
                : "у роботі"
              : task.status === "done"
                ? "завершено"
                : "в черзі"}
          </span>
        </div>
      </div>
    </div>
  );
}
