"use client";

import React from "react";
import {
  Clock,
  Play,
  Check,
  CheckCheck,
  RotateCcw,
  Flame,
  Timer,
  ArrowRightLeft,
  CalendarClock,
} from "lucide-react";
import { DEPARTMENT_MAP, TaskStatus, TaskWithUsers } from "@/lib/types";
import { formatDuration, formatTimeShort } from "@/lib/time";

interface TaskCardProps {
  task: TaskWithUsers;
  currentUserId: string;
  onMove: (taskId: string, newStatus: TaskStatus) => void;
  onOpen: (task: TaskWithUsers) => void;
  onDragStart?: (e: React.DragEvent, taskId: string) => void;
}

export function TaskCard({
  task,
  currentUserId,
  onMove,
  onOpen,
  onDragStart,
}: TaskCardProps) {
  const isMine = task.assigned_to === currentUserId;
  const isAssignedByOther = task.created_by !== task.assigned_to;
  const creatorDept = DEPARTMENT_MAP[task.creator_department];

  const activityLabel =
    task.status === "in_progress"
      ? `Активність: ${formatDuration(task.started_at || task.created_at)}`
      : task.status === "done"
        ? `Час виконання: ${formatDuration(task.started_at || task.created_at, task.completed_at)}`
        : `Створено ${formatDuration(task.created_at)} тому`;

  const activityTone =
    task.status === "in_progress"
      ? "bg-sky-500/10 text-sky-800"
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
          <span className="text-xs font-medium text-zinc-700 truncate max-w-[180px]">
            {task.assignee_name}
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
              task.seen_at || task.status !== "todo"
                ? "text-sky-600 font-medium"
                : "text-zinc-400"
            }`}
            title={
              task.seen_at
                ? `Виконавець переглянув(ла): ${formatTimeShort(task.seen_at)}`
                : task.status !== "todo"
                  ? "Взято в роботу"
                  : "Доставлено · ще не переглянуто виконавцем"
            }
          >
            {task.seen_at || task.status !== "todo" ? (
              <>
                <CheckCheck className="w-3.5 h-3.5" />
                {task.seen_at && (
                  <span className="text-[10px]">
                    {formatTimeShort(task.seen_at)}
                  </span>
                )}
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

        {task.status === "in_progress" && (
          <>
            <button
              type="button"
              onClick={() => onMove(task.id, "todo")}
              title="Повернути у Виконати"
              className="p-2.5 rounded-xl bg-white/80 hover:bg-white border border-zinc-200/70 text-zinc-600 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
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

      {/* Bottom time & activity strip */}
      <div className="mt-3 pt-2.5 border-t border-zinc-900/5 space-y-1.5">
        {task.status === "in_progress" && task.started_at && (
          <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-zinc-500">
            <ArrowRightLeft className="w-3 h-3 text-zinc-400 shrink-0" />
            <span>
              Взято в роботу:{" "}
              <strong className="font-medium text-zinc-700">
                {formatTimeShort(task.started_at)}
              </strong>
            </span>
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
              ? "у роботі"
              : task.status === "done"
                ? "завершено"
                : "в черзі"}
          </span>
        </div>
      </div>
    </div>
  );
}
