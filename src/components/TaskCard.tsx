"use client";

import React from "react";
import {
  Clock,
  Play,
  CheckCircle2,
  RotateCcw,
  Send,
  Flame,
  UserCheck,
  PenLine,
} from "lucide-react";
import { DEPARTMENT_MAP, TaskStatus, TaskWithUsers } from "@/lib/types";
import { formatDuration, formatTimeShort } from "@/lib/time";

interface TaskCardProps {
  task: TaskWithUsers;
  currentUserId: string;
  onMove: (taskId: string, newStatus: TaskStatus) => void;
  onOpen: (task: TaskWithUsers) => void;
  onHandoff: (task: TaskWithUsers) => void;
  onDragStart?: (e: React.DragEvent, taskId: string) => void;
}

export function TaskCard({
  task,
  currentUserId,
  onMove,
  onOpen,
  onHandoff,
  onDragStart,
}: TaskCardProps) {
  const isMine = task.assigned_to === currentUserId;
  const isAssignedByOther = task.created_by !== task.assigned_to;
  const creatorDept = DEPARTMENT_MAP[task.creator_department];

  return (
    <div
      draggable
      onDragStart={(e) => onDragStart?.(e, task.id)}
      onClick={() => onOpen(task)}
      className={`group bg-white rounded-xl border p-3.5 shadow-xs hover:shadow-md transition cursor-pointer select-none ${
        task.priority === "urgent"
          ? "border-rose-300 ring-1 ring-rose-100"
          : isMine
            ? "border-blue-200"
            : "border-slate-200"
      }`}
    >
      {/* Top row: priority + time */}
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          {task.priority === "urgent" && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
              <Flame className="w-3 h-3" />
              Терміново
            </span>
          )}
          {isMine && (
            <span className="inline-flex items-center text-[11px] font-medium px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
              Моя
            </span>
          )}
        </div>
        <span
          className="inline-flex items-center gap-1 text-[11px] text-slate-400 shrink-0"
          title="Час створення задачі"
        >
          <Clock className="w-3 h-3" />
          {formatTimeShort(task.created_at)}
        </span>
      </div>

      {/* Title & description */}
      <h3 className="text-[15px] font-semibold text-slate-900 leading-snug break-words">
        {task.title}
      </h3>
      {task.description && (
        <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">
          {task.description}
        </p>
      )}

      {/* People metadata */}
      <div className="mt-2.5 pt-2.5 border-t border-slate-100 space-y-1 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-slate-600 truncate">
            <UserCheck className="w-3.5 h-3.5 text-blue-500 shrink-0" />
            <span className="font-medium text-slate-800 truncate">
              {task.assignee_name}
            </span>
          </span>

          {task.status === "in_progress" && task.started_at && (
            <span className="text-[11px] font-medium text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded shrink-0">
              В роботі {formatDuration(task.started_at)}
            </span>
          )}
          {task.status === "done" && task.completed_at && (
            <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded shrink-0">
              ✓ {formatTimeShort(task.completed_at)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
          <PenLine className="w-3 h-3 shrink-0" />
          <span className="truncate">
            Написав(ла):{" "}
            <span
              className={
                isAssignedByOther ? "text-slate-600 font-medium" : ""
              }
            >
              {task.creator_name}
            </span>
            {isAssignedByOther && creatorDept ? ` (${creatorDept.shortName})` : ""}
          </span>
        </div>
      </div>

      {/* Quick action buttons (mobile-friendly tap targets) */}
      <div
        className="mt-3 flex items-center gap-1.5"
        onClick={(e) => e.stopPropagation()}
      >
        {task.status === "todo" && (
          <button
            type="button"
            onClick={() => onMove(task.id, "in_progress")}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-xs font-semibold transition"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            В роботу
          </button>
        )}

        {task.status === "in_progress" && (
          <>
            <button
              type="button"
              onClick={() => onMove(task.id, "todo")}
              title="Повернути у Виконати"
              className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onMove(task.id, "done")}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-xs font-semibold transition"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Готово
            </button>
          </>
        )}

        {task.status === "done" && (
          <button
            type="button"
            onClick={() => onMove(task.id, "in_progress")}
            className="inline-flex items-center justify-center gap-1 py-2 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Повернути
          </button>
        )}

        <button
          type="button"
          onClick={() => onHandoff(task)}
          title="Передати наступну задачу іншому працівнику"
          className={`inline-flex items-center justify-center gap-1 py-2 px-2.5 rounded-lg border text-xs font-medium transition ${
            task.status === "done"
              ? "flex-1 bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100"
              : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Send className="w-3.5 h-3.5" />
          <span>Передати</span>
        </button>
      </div>
    </div>
  );
}
