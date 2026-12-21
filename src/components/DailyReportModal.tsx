"use client";

import React, { useMemo, useState } from "react";
import {
  X,
  FileSpreadsheet,
  Download,
  Users,
  Building2,
  ChevronDown,
  ChevronUp,
  Clock,
  CheckCircle2,
} from "lucide-react";
import {
  DEPARTMENTS,
  DEPARTMENT_MAP,
  SafeUser,
  TaskWithUsers,
} from "@/lib/types";
import {
  formatMsDuration,
  formatTimeShort,
  getNetWorkMs,
} from "@/lib/time";

interface DailyReportModalProps {
  tasks: TaskWithUsers[];
  users: SafeUser[];
  onClose: () => void;
}

function toDateInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function isOnSelectedDate(iso: string | null | undefined, dateStr: string): boolean {
  if (!iso) return false;
  return toDateInputValue(new Date(iso)) === dateStr;
}

export function DailyReportModal({
  tasks,
  users,
  onClose,
}: DailyReportModalProps) {
  const todayStr = toDateInputValue(new Date());
  const yesterdayStr = (() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return toDateInputValue(d);
  })();

  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [tab, setTab] = useState<"employees" | "departments">("employees");
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);

  // Задачі, які стосуються обраного дня (створені, взяті в роботу або завершені у цей день)
  const dayTasks = useMemo(() => {
    return tasks.filter(
      (t) =>
        isOnSelectedDate(t.completed_at, selectedDate) ||
        isOnSelectedDate(t.started_at, selectedDate) ||
        isOnSelectedDate(t.created_at, selectedDate)
    );
  }, [tasks, selectedDate]);

  const activeEmployees = useMemo(
    () =>
      users
        .filter((u) => u.is_active && u.username !== "admin")
        .sort((a, b) => a.full_name.localeCompare(b.full_name, "uk")),
    [users]
  );

  const summary = useMemo(() => {
    const doneTasks = dayTasks.filter(
      (t) => t.status === "done" && isOnSelectedDate(t.completed_at, selectedDate)
    );
    const inProgress = dayTasks.filter((t) => t.status === "in_progress").length;
    const todo = dayTasks.filter((t) => t.status === "todo").length;
    const totalMs = doneTasks.reduce((sum, t) => sum + getNetWorkMs(t), 0);
    const avgMs = doneTasks.length > 0 ? totalMs / doneTasks.length : 0;
    return {
      done: doneTasks.length,
      inProgress,
      todo,
      totalMs,
      avgMs,
    };
  }, [dayTasks, selectedDate]);

  const employeeRows = useMemo(() => {
    return activeEmployees
      .map((emp) => {
        const empTasks = dayTasks.filter(
          (t) =>
            t.assigned_to === emp.id ||
            Boolean(t.assignee_ids?.includes(emp.id))
        );
        const doneTasks = empTasks.filter(
          (t) =>
            t.status === "done" && isOnSelectedDate(t.completed_at, selectedDate)
        );
        const inProgress = empTasks.filter(
          (t) => t.status === "in_progress"
        ).length;
        const todo = empTasks.filter((t) => t.status === "todo").length;
        const totalMs = doneTasks.reduce((sum, t) => sum + getNetWorkMs(t), 0);
        const avgMs = doneTasks.length > 0 ? totalMs / doneTasks.length : 0;
        return {
          emp,
          tasks: empTasks,
          done: doneTasks.length,
          inProgress,
          todo,
          totalMs,
          avgMs,
        };
      })
      .sort((a, b) => b.done - a.done || b.inProgress - a.inProgress || b.totalMs - a.totalMs);
  }, [activeEmployees, dayTasks, selectedDate]);

  const deptRows = useMemo(() => {
    return DEPARTMENTS.map((dept) => {
      const dTasks = dayTasks.filter((t) => t.department === dept.id);
      const doneTasks = dTasks.filter(
        (t) =>
          t.status === "done" && isOnSelectedDate(t.completed_at, selectedDate)
      );
      const inProgress = dTasks.filter((t) => t.status === "in_progress").length;
      const todo = dTasks.filter((t) => t.status === "todo").length;
      const totalMs = doneTasks.reduce((sum, t) => sum + getNetWorkMs(t), 0);
      const avgMs = doneTasks.length > 0 ? totalMs / doneTasks.length : 0;
      return {
        dept,
        done: doneTasks.length,
        inProgress,
        todo,
        totalMs,
        avgMs,
      };
    }).sort((a, b) => b.done - a.done || b.inProgress - a.inProgress);
  }, [dayTasks, selectedDate]);

  function handleDownloadCsv() {
    const sep = ";";
    const lines: string[] = [];

    lines.push(`Щоденний аналітичний звіт за ${selectedDate}`);
    lines.push("");
    lines.push("ПО ПРАЦІВНИКАХ");
    lines.push(
      ["ПІБ", "Відділ", "Виконано", "В роботі", "Черга", "Усього часу", "Середній час"].join(sep)
    );
    for (const r of employeeRows) {
      const deptName = DEPARTMENT_MAP[r.emp.department]?.name ?? r.emp.department;
      lines.push(
        [
          `"${r.emp.full_name.replace(/"/g, '""')}"`,
          deptName,
          r.done,
          r.inProgress,
          r.todo,
          r.totalMs > 0 ? formatMsDuration(r.totalMs) : "—",
          r.avgMs > 0 ? formatMsDuration(r.avgMs) : "—",
        ].join(sep)
      );
    }

    lines.push("");
    lines.push("ПО ВІДДІЛАХ");
    lines.push(
      ["Відділ", "Виконано", "В роботі", "Черга", "Усього часу", "Середній час"].join(sep)
    );
    for (const d of deptRows) {
      lines.push(
        [
          d.dept.name,
          d.done,
          d.inProgress,
          d.todo,
          d.totalMs > 0 ? formatMsDuration(d.totalMs) : "—",
          d.avgMs > 0 ? formatMsDuration(d.avgMs) : "—",
        ].join(sep)
      );
    }

    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Zvit_${selectedDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/35 backdrop-blur-md p-0 sm:p-4">
      <div className="w-full sm:max-w-4xl glass-modal rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-zinc-900 truncate">
                Щоденний звіт
              </h2>
              <p className="text-xs text-zinc-500 truncate">
                Виконано, чистий час роботи (без пауз) та середній час за день
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold transition"
              title="Завантажити таблицю для Excel"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Excel</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-zinc-400 hover:text-zinc-800 hover:bg-white/70"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Date & Tabs Bar */}
        <div className="px-5 py-3 bg-white/60 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 bg-zinc-900/5 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setTab("employees")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                tab === "employees"
                  ? "bg-white text-zinc-900 shadow-xs"
                  : "text-zinc-600"
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              По працівниках
            </button>
            <button
              type="button"
              onClick={() => setTab("departments")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                tab === "departments"
                  ? "bg-white text-zinc-900 shadow-xs"
                  : "text-zinc-600"
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              По відділах
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setSelectedDate(todayStr)}
              className={`px-2.5 py-1 rounded-full text-xs font-medium transition ${
                selectedDate === todayStr
                  ? "bg-zinc-900 text-white"
                  : "bg-white border border-zinc-200 text-zinc-600"
              }`}
            >
              Сьогодні
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(yesterdayStr)}
              className={`px-2.5 py-1 rounded-full text-xs font-medium transition ${
                selectedDate === yesterdayStr
                  ? "bg-zinc-900 text-white"
                  : "bg-white border border-zinc-200 text-zinc-600"
              }`}
            >
              Вчора
            </button>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="px-2.5 py-1 rounded-xl bg-white border border-zinc-300 text-xs font-medium text-zinc-800"
            />
          </div>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
          {/* Summary cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-2xl bg-white border border-zinc-200">
              <div className="text-[11px] text-zinc-500">Виконано</div>
              <div className="text-xl font-bold text-emerald-700 mt-0.5 flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" />
                {summary.done}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-white border border-zinc-200">
              <div className="text-[11px] text-zinc-500">В роботі / Черга</div>
              <div className="text-xl font-bold text-sky-700 mt-0.5">
                {summary.inProgress}{" "}
                <span className="text-sm font-medium text-zinc-400">
                  / {summary.todo}
                </span>
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-white border border-zinc-200">
              <div className="text-[11px] text-zinc-500">Усього часу</div>
              <div className="text-xl font-bold text-zinc-900 mt-0.5">
                {summary.totalMs > 0 ? formatMsDuration(summary.totalMs) : "—"}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-white border border-zinc-200">
              <div className="text-[11px] text-zinc-500">Середній час</div>
              <div className="text-xl font-bold text-zinc-900 mt-0.5 flex items-center gap-1">
                <Clock className="w-4 h-4 text-zinc-400" />
                {summary.avgMs > 0 ? formatMsDuration(summary.avgMs) : "—"}
              </div>
            </div>
          </div>

          {tab === "employees" ? (
            <div className="rounded-2xl bg-white border border-zinc-200 overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-zinc-50 border-b border-zinc-200 text-[11px] uppercase text-zinc-500">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold">Працівник</th>
                    <th className="px-2.5 py-2.5 font-semibold text-center">Готово</th>
                    <th className="px-2.5 py-2.5 font-semibold text-center">Робота</th>
                    <th className="px-2.5 py-2.5 font-semibold text-center">Черга</th>
                    <th className="px-2.5 py-2.5 font-semibold text-right">Усього часу</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">Середній</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {employeeRows.map((row) => {
                    const dept = DEPARTMENT_MAP[row.emp.department];
                    const isOpen = expandedUserId === row.emp.id;
                    return (
                      <React.Fragment key={row.emp.id}>
                        <tr
                          onClick={() =>
                            setExpandedUserId(isOpen ? null : row.emp.id)
                          }
                          className="hover:bg-slate-50 cursor-pointer transition"
                        >
                          <td className="px-3.5 py-2.5">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-zinc-900">
                                {row.emp.full_name}
                              </span>
                              {row.tasks.length > 0 &&
                                (isOpen ? (
                                  <ChevronUp className="w-3.5 h-3.5 text-zinc-400" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
                                ))}
                            </div>
                            {dept && (
                              <span
                                className={`inline-block mt-0.5 text-[10px] font-medium px-1.5 py-0.2 rounded-full ${dept.badgeBg} ${dept.badgeText}`}
                              >
                                {dept.shortName}
                              </span>
                            )}
                          </td>
                          <td className="px-2.5 py-2.5 text-center font-bold text-emerald-700">
                            {row.done}
                          </td>
                          <td className="px-2.5 py-2.5 text-center font-semibold text-sky-700">
                            {row.inProgress}
                          </td>
                          <td className="px-2.5 py-2.5 text-center text-zinc-600">
                            {row.todo}
                          </td>
                          <td className="px-2.5 py-2.5 text-right font-medium text-zinc-800 whitespace-nowrap">
                            {row.totalMs > 0 ? formatMsDuration(row.totalMs) : "—"}
                          </td>
                          <td className="px-3.5 py-2.5 text-right text-zinc-600 whitespace-nowrap">
                            {row.avgMs > 0 ? formatMsDuration(row.avgMs) : "—"}
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className="bg-slate-50/90">
                            <td colSpan={6} className="px-4 py-2.5">
                              {row.tasks.length === 0 ? (
                                <div className="text-xs text-zinc-400">
                                  Немає задач за обраний день
                                </div>
                              ) : (
                                <div className="space-y-1.5">
                                  {row.tasks.map((t) => (
                                    <div
                                      key={t.id}
                                      className="flex items-center justify-between gap-2 text-xs bg-white px-3 py-1.5 rounded-lg border border-zinc-200"
                                    >
                                      <span className="text-zinc-800 truncate">
                                        {t.status === "done"
                                          ? "✅"
                                          : t.status === "in_progress"
                                            ? "🔵"
                                            : "⚪"}{" "}
                                        {t.title}
                                      </span>
                                      <span className="text-[11px] text-zinc-500 whitespace-nowrap shrink-0">
                                        {t.status === "done"
                                          ? `${formatMsDuration(getNetWorkMs(t))} · ${formatTimeShort(t.completed_at)}`
                                          : t.status === "in_progress"
                                            ? `у роботі ${formatMsDuration(getNetWorkMs(t))}`
                                            : "в черзі"}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-2xl bg-white border border-zinc-200 overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-zinc-50 border-b border-zinc-200 text-[11px] uppercase text-zinc-500">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold">Відділ</th>
                    <th className="px-2.5 py-2.5 font-semibold text-center">Готово</th>
                    <th className="px-2.5 py-2.5 font-semibold text-center">Робота</th>
                    <th className="px-2.5 py-2.5 font-semibold text-center">Черга</th>
                    <th className="px-2.5 py-2.5 font-semibold text-right">Усього часу</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">Середній</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {deptRows.map((row) => (
                    <tr key={row.dept.id} className="hover:bg-slate-50">
                      <td className="px-3.5 py-2.5 font-semibold text-zinc-900">
                        <span
                          className="inline-block w-2 h-2 rounded-full mr-2"
                          style={{ backgroundColor: row.dept.color }}
                        />
                        {row.dept.name}
                      </td>
                      <td className="px-2.5 py-2.5 text-center font-bold text-emerald-700">
                        {row.done}
                      </td>
                      <td className="px-2.5 py-2.5 text-center font-semibold text-sky-700">
                        {row.inProgress}
                      </td>
                      <td className="px-2.5 py-2.5 text-center text-zinc-600">
                        {row.todo}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-medium text-zinc-800 whitespace-nowrap">
                        {row.totalMs > 0 ? formatMsDuration(row.totalMs) : "—"}
                      </td>
                      <td className="px-3.5 py-2.5 text-right text-zinc-600 whitespace-nowrap">
                        {row.avgMs > 0 ? formatMsDuration(row.avgMs) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
