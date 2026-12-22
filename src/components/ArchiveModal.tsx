"use client";

import React, { useMemo, useState } from "react";
import {
  X,
  Archive,
  Search,
  RotateCcw,
  Timer,
  CheckCircle2,
} from "lucide-react";
import {
  Department,
  DEPARTMENT_MAP,
  DepartmentId,
  TaskWithUsers,
} from "@/lib/types";
import {
  formatFullDateTime,
  formatMsDuration,
  formatTimeShort,
  getNetWorkMs,
} from "@/lib/time";

interface ArchiveModalProps {
  archivedTasks: TaskWithUsers[];
  visibleDepartments: Department[];
  onOpenTask: (task: TaskWithUsers) => void;
  onRestoreToWork: (taskId: string) => void;
  onClose: () => void;
}

export function ArchiveModal({
  archivedTasks,
  visibleDepartments,
  onOpenTask,
  onRestoreToWork,
  onClose,
}: ArchiveModalProps) {
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState<string>("all");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return archivedTasks
      .filter((t) => {
        if (deptFilter !== "all" && t.department !== (deptFilter as DepartmentId)) {
          return false;
        }
        if (q) {
          const hay = `${t.title} ${t.description} ${t.assignee_name} ${t.creator_name}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aMs = new Date(a.completed_at || a.updated_at).getTime();
        const bMs = new Date(b.completed_at || b.updated_at).getTime();
        return bMs - aMs;
      });
  }, [archivedTasks, search, deptFilter]);

  const groupedByDay = useMemo(() => {
    const groups: { key: string; label: string; items: TaskWithUsers[] }[] = [];
    const byKey = new Map<string, TaskWithUsers[]>();
    const pad = (n: number) => String(n).padStart(2, "0");

    for (const task of filtered) {
      const d = new Date(task.completed_at || task.updated_at);
      const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key)!.push(task);
    }

    const now = new Date();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const yestKey = `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(yesterday.getDate())}`;

    for (const [key, items] of byKey.entries()) {
      const d = new Date(items[0].completed_at || items[0].updated_at);
      const dateStr = d.toLocaleDateString("uk-UA", {
        weekday: "short",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      });
      const prefix =
        key === todayKey ? "Сьогодні · " : key === yestKey ? "Вчора · " : "";
      groups.push({ key, label: `${prefix}${dateStr}`, items });
    }
    return groups;
  }, [filtered]);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/35 backdrop-blur-md p-0 sm:p-4">
      <div className="w-full sm:max-w-2xl glass-modal rounded-t-3xl sm:rounded-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-zinc-900 text-white flex items-center justify-center">
              <Archive className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-zinc-900">
                Архів виконаних задач ({archivedTasks.length})
              </h2>
              <p className="text-xs text-zinc-500">
                Готові задачі автоматично переходять сюди через 24 години після виконання
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-zinc-400 hover:text-zinc-800 hover:bg-white/70"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search & Dept filter */}
        <div className="px-5 py-3 bg-white/50 border-b border-zinc-200/70 flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Пошук за назвою або працівником..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-white/85 border border-zinc-200 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900/15"
            />
          </div>

          {visibleDepartments.length > 1 && (
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-white/85 border border-zinc-200 text-xs font-medium"
            >
              <option value="all">Усі доступні відділи</option>
              {visibleDepartments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* List */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-2.5">
          {filtered.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-zinc-900/5 text-zinc-400 flex items-center justify-center mx-auto">
                <Archive className="w-6 h-6" />
              </div>
              <p className="text-sm font-medium text-zinc-600">
                {archivedTasks.length === 0
                  ? "В архіві поки порожньо"
                  : "За вашим пошуком нічого не знайдено"}
              </p>
              <p className="text-xs text-zinc-400 max-w-xs mx-auto">
                Коли задача перебуває в колонці «Готово» понад 24 години, вона
                автоматично переноситься сюди, щоб не перевантажувати дошку.
              </p>
            </div>
          ) : (
            groupedByDay.map((group) => (
              <div key={group.key} className="space-y-2">
                <div className="sticky top-0 z-10 flex items-center justify-between px-3 py-1.5 rounded-xl bg-zinc-100/95 backdrop-blur-sm border border-zinc-200/80 text-xs font-semibold text-zinc-700 capitalize">
                  <span>{group.label}</span>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-white text-zinc-600 border border-zinc-200">
                    {group.items.length}
                  </span>
                </div>
                {group.items.map((task) => {
              const dept = DEPARTMENT_MAP[task.department];
              return (
                <div
                  key={task.id}
                  onClick={() => onOpenTask(task)}
                  className="p-3.5 rounded-2xl bg-white/80 hover:bg-white border border-white transition cursor-pointer space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap mb-1">
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700">
                          <CheckCircle2 className="w-3 h-3" />
                          Готово
                        </span>
                        {dept && (
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${dept.badgeBg} ${dept.badgeText}`}
                          >
                            {dept.shortName}
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-semibold text-zinc-900 break-words">
                        {task.title}
                      </h3>
                      {task.description && (
                        <p className="text-xs text-zinc-500 mt-0.5 line-clamp-2">
                          {task.description}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRestoreToWork(task.id);
                      }}
                      title="Повернути в роботу на дошку"
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-zinc-900/5 hover:bg-zinc-900 hover:text-white text-zinc-700 text-[11px] font-medium transition"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span className="hidden sm:inline">В роботу</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-900/5 text-[11px] text-zinc-500">
                    <div className="space-y-0.5">
                      <div>
                        Виконавець:{" "}
                        <b className="text-zinc-700">{task.assignee_name}</b>
                        {task.created_by !== task.assigned_to && (
                          <span> · Створив(ла): {task.creator_name}</span>
                        )}
                      </div>
                      <div>
                        Виконано:{" "}
                        <b className="text-emerald-700">
                          {formatFullDateTime(
                            task.completed_at || task.updated_at
                          )}
                        </b>
                        {" · "}Створено: {formatTimeShort(task.created_at)}
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-800 font-medium">
                      <Timer className="w-3 h-3" />
                      {formatMsDuration(getNetWorkMs(task))}
                    </span>
                  </div>
                </div>
              );
            })}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
