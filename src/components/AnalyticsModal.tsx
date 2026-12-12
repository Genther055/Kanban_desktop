"use client";

import React, { useMemo, useState } from "react";
import {
  X,
  BarChart3,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flame,
  TrendingUp,
  Users,
  Building2,
} from "lucide-react";
import {
  DEPARTMENT_MAP,
  DEPARTMENTS,
  DepartmentId,
  SafeUser,
  TaskWithUsers,
} from "@/lib/types";

interface AnalyticsModalProps {
  tasks: TaskWithUsers[];
  users: SafeUser[];
  onClose: () => void;
}

type Period = "today" | "7d" | "30d" | "all";

function formatAvgMinutes(mins: number | null): string {
  if (mins === null) return "—";
  if (mins < 60) return `${Math.round(mins)} хв`;
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return m > 0 ? `${h} г ${m} хв` : `${h} год`;
}

export function AnalyticsModal({
  tasks,
  users,
  onClose,
}: AnalyticsModalProps) {
  const [period, setPeriod] = useState<Period>("7d");
  const [deptFilter, setDeptFilter] = useState<string>("all");
  const [tab, setTab] = useState<"overview" | "employees">("overview");

  const filteredTasks = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ).getTime();
    const cutoff =
      period === "today"
        ? startOfToday
        : period === "7d"
          ? now.getTime() - 7 * 86_400_000
          : period === "30d"
            ? now.getTime() - 30 * 86_400_000
            : 0;

    return tasks.filter((t) => {
      if (cutoff > 0 && new Date(t.created_at).getTime() < cutoff) {
        return false;
      }
      return true;
    });
  }, [tasks, period]);

  const activeEmployees = useMemo(
    () => users.filter((u) => u.is_active && u.role !== "admin"),
    [users]
  );

  // Global summary KPIs
  const summary = useMemo(() => {
    const total = filteredTasks.length;
    const done = filteredTasks.filter((t) => t.status === "done").length;
    const inProgress = filteredTasks.filter(
      (t) => t.status === "in_progress"
    ).length;
    const todo = filteredTasks.filter((t) => t.status === "todo").length;
    const urgentOpen = filteredTasks.filter(
      (t) => t.priority === "urgent" && t.status !== "done"
    ).length;

    const nowMs = Date.now();
    const stuckTasks = filteredTasks.filter((t) => {
      if (t.status === "in_progress" && t.started_at) {
        return nowMs - new Date(t.started_at).getTime() > 3 * 3600_000;
      }
      if (t.status === "todo") {
        return nowMs - new Date(t.created_at).getTime() > 24 * 3600_000;
      }
      return false;
    });

    const durations: number[] = [];
    for (const t of filteredTasks) {
      if (t.status === "done" && t.started_at && t.completed_at) {
        const diff =
          (new Date(t.completed_at).getTime() -
            new Date(t.started_at).getTime()) /
          60_000;
        if (diff >= 0 && diff < 24 * 60 * 14) durations.push(diff);
      }
    }
    const avgDuration =
      durations.length > 0
        ? durations.reduce((a, b) => a + b, 0) / durations.length
        : null;

    const kpiPercent = total > 0 ? Math.round((done / total) * 100) : 0;

    return {
      total,
      done,
      inProgress,
      todo,
      urgentOpen,
      stuckTasks,
      avgDuration,
      kpiPercent,
    };
  }, [filteredTasks]);

  // Department stats
  const deptStats = useMemo(() => {
    return DEPARTMENTS.map((dept) => {
      const deptTasks = filteredTasks.filter((t) => t.department === dept.id);
      const todo = deptTasks.filter((t) => t.status === "todo").length;
      const inProgress = deptTasks.filter(
        (t) => t.status === "in_progress"
      ).length;
      const done = deptTasks.filter((t) => t.status === "done").length;
      const total = deptTasks.length;
      const active = todo + inProgress;
      const urgent = deptTasks.filter(
        (t) => t.priority === "urgent" && t.status !== "done"
      ).length;
      const kpi = total > 0 ? Math.round((done / total) * 100) : 0;
      const staffCount = activeEmployees.filter(
        (u) => u.department === dept.id || u.secondary_department === dept.id
      ).length;
      const loadPerPerson =
        staffCount > 0 ? Number((active / staffCount).toFixed(1)) : active;

      return {
        dept,
        total,
        todo,
        inProgress,
        done,
        active,
        urgent,
        kpi,
        staffCount,
        loadPerPerson,
      };
    }).sort((a, b) => b.active - a.active || b.total - a.total);
  }, [filteredTasks, activeEmployees]);

  // Per-employee KPI & workload
  const employeeStats = useMemo(() => {
    return activeEmployees
      .map((emp) => {
        const empTasks = filteredTasks.filter((t) => t.assigned_to === emp.id);
        const todo = empTasks.filter((t) => t.status === "todo").length;
        const inProgress = empTasks.filter(
          (t) => t.status === "in_progress"
        ).length;
        const done = empTasks.filter((t) => t.status === "done").length;
        const total = empTasks.length;
        const active = todo + inProgress;
        const urgent = empTasks.filter(
          (t) => t.priority === "urgent" && t.status !== "done"
        ).length;
        const kpi = total > 0 ? Math.round((done / total) * 100) : 0;

        const durations: number[] = [];
        for (const t of empTasks) {
          if (t.status === "done" && t.started_at && t.completed_at) {
            const diff =
              (new Date(t.completed_at).getTime() -
                new Date(t.started_at).getTime()) /
              60_000;
            if (diff >= 0 && diff < 24 * 60 * 14) durations.push(diff);
          }
        }
        const avgMin =
          durations.length > 0
            ? durations.reduce((a, b) => a + b, 0) / durations.length
            : null;

        let loadLevel: "overloaded" | "busy" | "free" = "free";
        if (active >= 4 || urgent >= 2) {
          loadLevel = "overloaded";
        } else if (active >= 1) {
          loadLevel = "busy";
        }

        return {
          emp,
          total,
          todo,
          inProgress,
          done,
          active,
          urgent,
          kpi,
          avgMin,
          loadLevel,
        };
      })
      .sort((a, b) => b.active - a.active || b.done - a.done);
  }, [activeEmployees, filteredTasks]);

  const overloadedEmployees = useMemo(
    () => employeeStats.filter((e) => e.loadLevel === "overloaded"),
    [employeeStats]
  );

  const visibleEmployees = useMemo(() => {
    if (deptFilter === "all") return employeeStats;
    return employeeStats.filter(
      (e) =>
        e.emp.department === (deptFilter as DepartmentId) ||
        e.emp.secondary_department === (deptFilter as DepartmentId)
    );
  }, [employeeStats, deptFilter]);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/35 backdrop-blur-md p-0 sm:p-4">
      <div className="w-full sm:max-w-4xl glass-modal rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-zinc-900 text-white flex items-center justify-center">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-zinc-900">
                Аналітика та KPI команди
              </h2>
              <p className="text-xs text-zinc-500">
                Завантаженість відділів і кожного працівника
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

        {/* Period & Tab Bar */}
        <div className="px-5 py-3 bg-white/50 border-b border-zinc-200/70 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 bg-zinc-900/5 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setTab("overview")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                tab === "overview"
                  ? "bg-white text-zinc-900 shadow-xs"
                  : "text-zinc-600"
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              Відділи та огляд
            </button>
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
              По працівниках ({activeEmployees.length})
            </button>
          </div>

          <div className="flex items-center gap-1">
            {(
              [
                ["today", "Сьогодні"],
                ["7d", "7 днів"],
                ["30d", "30 днів"],
                ["all", "Усі"],
              ] as [Period, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPeriod(key)}
                className={`px-2.5 py-1 rounded-full text-xs font-medium transition ${
                  period === key
                    ? "bg-zinc-900 text-white"
                    : "bg-white/70 text-zinc-600 hover:bg-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-5">
          {/* 4 Top KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl bg-white/80 border border-white">
              <div className="text-[11px] font-medium text-zinc-500">
                Загальний KPI
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-zinc-900">
                  {summary.kpiPercent}%
                </span>
                <span className="text-xs text-emerald-700 font-medium">
                  {summary.done}/{summary.total}
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full rounded-full bg-zinc-200/80 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${summary.kpiPercent}%` }}
                />
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-white/80 border border-white">
              <div className="text-[11px] font-medium text-zinc-500">
                Зараз у роботі
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-sky-700">
                  {summary.inProgress}
                </span>
                <span className="text-xs text-zinc-500">
                  + {summary.todo} в черзі
                </span>
              </div>
              <div className="mt-2 text-[11px] text-zinc-400">
                Активних задач: {summary.inProgress + summary.todo}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-white/80 border border-white">
              <div className="text-[11px] font-medium text-zinc-500">
                Середній час
              </div>
              <div className="mt-1 text-2xl font-bold text-zinc-900">
                {formatAvgMinutes(summary.avgDuration)}
              </div>
              <div className="mt-2 text-[11px] text-zinc-400 flex items-center gap-1">
                <Clock className="w-3 h-3" />
                від «В роботу» до «Готово»
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-white/80 border border-white">
              <div className="text-[11px] font-medium text-zinc-500">
                Потребують уваги
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span
                  className={`text-2xl font-bold ${
                    summary.urgentOpen + summary.stuckTasks.length > 0
                      ? "text-rose-600"
                      : "text-emerald-600"
                  }`}
                >
                  {summary.urgentOpen + summary.stuckTasks.length}
                </span>
              </div>
              <div className="mt-2 text-[11px] text-zinc-500">
                Термінових: {summary.urgentOpen} · Завислих:{" "}
                {summary.stuckTasks.length}
              </div>
            </div>
          </div>

          {tab === "overview" && (
            <>
              {/* Manager Alerts / Insights */}
              {(overloadedEmployees.length > 0 ||
                summary.stuckTasks.length > 0) && (
                <div className="p-4 rounded-2xl bg-amber-50/85 border border-amber-200/80 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900 uppercase tracking-wide">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    Сигнали для керівника
                  </div>
                  {overloadedEmployees.length > 0 && (
                    <div className="text-xs text-amber-900">
                      <b>Перевантажені працівники:</b>{" "}
                      {overloadedEmployees
                        .map(
                          (e) =>
                            `${e.emp.full_name} (${e.active} активних${e.urgent ? `, ${e.urgent} терм.` : ""})`
                        )
                        .join("; ")}
                    </div>
                  )}
                  {summary.stuckTasks.length > 0 && (
                    <div className="text-xs text-amber-900">
                      <b>Довго без руху ({summary.stuckTasks.length}):</b>{" "}
                      {summary.stuckTasks
                        .slice(0, 3)
                        .map(
                          (t) =>
                            `«${t.title}» (${t.assignee_name}, ${DEPARTMENT_MAP[t.department]?.shortName})`
                        )
                        .join("; ")}
                      {summary.stuckTasks.length > 3 ? " та інші..." : ""}
                    </div>
                  )}
                </div>
              )}

              {/* Department Workload Bars */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4 text-zinc-600" />
                    Завантаженість та KPI по відділах
                  </h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {deptStats.map((row) => (
                    <div
                      key={row.dept.id}
                      className="p-3.5 rounded-2xl bg-white/80 border border-white space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: row.dept.color }}
                          />
                          <span className="font-semibold text-sm text-zinc-900 truncate">
                            {row.dept.name}
                          </span>
                          <span className="text-[11px] text-zinc-400">
                            ({row.staffCount} ос.)
                          </span>
                        </div>
                        <span className="text-xs font-bold text-zinc-900 shrink-0">
                          KPI {row.kpi}%
                        </span>
                      </div>

                      {/* Stacked progress bar */}
                      <div className="h-2 w-full rounded-full bg-zinc-200/70 overflow-hidden flex">
                        {row.total > 0 && (
                          <>
                            <div
                              className="h-full bg-emerald-500"
                              style={{
                                width: `${(row.done / row.total) * 100}%`,
                              }}
                              title={`Готово: ${row.done}`}
                            />
                            <div
                              className="h-full bg-sky-500"
                              style={{
                                width: `${(row.inProgress / row.total) * 100}%`,
                              }}
                              title={`В роботі: ${row.inProgress}`}
                            />
                            <div
                              className="h-full bg-zinc-400"
                              style={{
                                width: `${(row.todo / row.total) * 100}%`,
                              }}
                              title={`Виконати: ${row.todo}`}
                            />
                          </>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-zinc-500">
                        <span>
                          Черга: <b>{row.todo}</b> · Робота:{" "}
                          <b className="text-sky-700">{row.inProgress}</b> ·
                          Готово:{" "}
                          <b className="text-emerald-700">{row.done}</b>
                        </span>
                        {row.urgent > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-rose-600 font-semibold">
                            <Flame className="w-3 h-3" />
                            {row.urgent}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === "employees" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-zinc-500">
                  Сортування: від найбільш завантажених
                </span>
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-white/85 border border-zinc-200 text-xs font-medium"
                >
                  <option value="all">Усі відділи</option>
                  {DEPARTMENTS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="divide-y divide-zinc-200/60 rounded-2xl bg-white/80 border border-white overflow-hidden">
                {visibleEmployees.map((item) => {
                  const dept = DEPARTMENT_MAP[item.emp.department];
                  const statusBadge =
                    item.loadLevel === "overloaded"
                      ? {
                          text: "Перевантажений",
                          cls: "bg-rose-100 text-rose-700",
                        }
                      : item.loadLevel === "busy"
                        ? {
                            text: "У роботі",
                            cls: "bg-sky-100 text-sky-700",
                          }
                        : {
                            text: "Вільний",
                            cls: "bg-emerald-100 text-emerald-700",
                          };

                  return (
                    <div
                      key={item.emp.id}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-sm text-zinc-900">
                            {item.emp.full_name}
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${statusBadge.cls}`}
                          >
                            {statusBadge.text}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 mt-1 text-[11px] text-zinc-500">
                          {dept && (
                            <span
                              className={`px-2 py-0.5 rounded-full font-medium ${dept.badgeBg} ${dept.badgeText}`}
                            >
                              {dept.shortName}
                            </span>
                          )}
                          <span>Середній час: {formatAvgMinutes(item.avgMin)}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 text-xs shrink-0">
                        <div className="text-center min-w-[42px]">
                          <div className="font-bold text-zinc-700">
                            {item.todo}
                          </div>
                          <div className="text-[10px] text-zinc-400">Черга</div>
                        </div>
                        <div className="text-center min-w-[42px]">
                          <div className="font-bold text-sky-700">
                            {item.inProgress}
                          </div>
                          <div className="text-[10px] text-zinc-400">
                            Робота
                          </div>
                        </div>
                        <div className="text-center min-w-[42px]">
                          <div className="font-bold text-emerald-700 flex items-center justify-center gap-0.5">
                            <CheckCircle2 className="w-3 h-3" />
                            {item.done}
                          </div>
                          <div className="text-[10px] text-zinc-400">
                            Готово
                          </div>
                        </div>
                        <div className="text-center min-w-[48px] pl-2 border-l border-zinc-200/80">
                          <div className="font-bold text-zinc-900">
                            {item.kpi}%
                          </div>
                          <div className="text-[10px] text-zinc-400">KPI</div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
