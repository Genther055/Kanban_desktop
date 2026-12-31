"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  X,
  BarChart3,
  CheckCircle2,
  Clock,
  Flame,
  Users,
  Building2,
  RefreshCw,
  Loader2,
} from "lucide-react";
import {
  DEPARTMENTS,
  DEPARTMENT_MAP,
  DepartmentId,
  parseExtraDepartments,
  SafeUser,
  TaskPriority,
  TaskStatus,
  userHasDepartment,
} from "@/lib/types";
import { formatPresenceLabel } from "@/lib/time";

interface WorkloadTaskSummary {
  id: string;
  title: string;
  department: DepartmentId;
  due_date: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  assigned_to: string;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  paused_total_ms?: number;
}

interface AnalyticsModalProps {
  isAdmin: boolean;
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

export function AnalyticsModal({ isAdmin, onClose }: AnalyticsModalProps) {
  const [period, setPeriod] = useState<Period>("7d");
  const [deptFilter, setDeptFilter] = useState<string>("all");
  const [tab, setTab] = useState<"overview" | "employees">("overview");
  const [loading, setLoading] = useState(true);
  const [alertTab, setAlertTab] = useState<"urgent" | "overdue" | "today" | "stale">("urgent");
  const [regSearch, setRegSearch] = useState("");
  const [regDept, setRegDept] = useState<string>("all");
  const [regOnlyOverdue, setRegOnlyOverdue] = useState(false);
  const canSeeAlerts = true;
  const [refreshing, setRefreshing] = useState(false);
  const [users, setUsers] = useState<SafeUser[]>([]);
  const [tasks, setTasks] = useState<WorkloadTaskSummary[]>([]);

  const alertGroups = useMemo(() => {
    const now = new Date();
    const endOfToday = new Date(now);
    endOfToday.setHours(23, 59, 59, 999);
    const threeDaysMs = 3 * 24 * 60 * 60 * 1000;

    const urgent = tasks.filter(
      (t) => t.status !== "done" && t.priority === "urgent"
    );
    const overdue = tasks.filter(
      (t) => t.status !== "done" && t.due_date && new Date(t.due_date) < now
    );
    const today = tasks.filter(
      (t) =>
        t.status !== "done" &&
        t.due_date &&
        new Date(t.due_date) >= now &&
        new Date(t.due_date) <= endOfToday
    );
    const stale = tasks.filter((t) => {
      if (t.status !== "in_progress") return false;
      const ref = t.started_at || t.created_at;
      return now.getTime() - new Date(ref).getTime() > threeDaysMs;
    });
    return { urgent, overdue, today, stale };
  }, [tasks]);
  const [error, setError] = useState<string | null>(null);

  const loadWorkload = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/workload?t=${Date.now()}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        setError("Не вдалося завантажити дані");
        return;
      }
      const data = await res.json();
      setUsers(data.users || []);
      setTasks(data.tasks || []);
    } catch {
      setError("Помилка з'єднання");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadWorkload(false);
  }, [loadWorkload]);

  const visibleDepartments = useMemo(
    () =>
      isAdmin ? DEPARTMENTS : DEPARTMENTS.filter((d) => d.id !== "accounting"),
    [isAdmin]
  );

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
    () => users.filter((u) => u.is_active && u.username !== "admin"),
    [users]
  );

  // Global summary
  const summary = useMemo(() => {
    const total = filteredTasks.length;
    const done = filteredTasks.filter((t) => t.status === "done").length;
    const inProgress = filteredTasks.filter(
      (t) => t.status === "in_progress"
    ).length;
    const todo = filteredTasks.filter((t) => t.status === "todo").length;

    const durations: number[] = [];
    for (const t of filteredTasks) {
      if (t.status === "done" && t.started_at && t.completed_at) {
        const netMs = Math.max(
          0,
          new Date(t.completed_at).getTime() -
            new Date(t.started_at).getTime() -
            (t.paused_total_ms || 0)
        );
        const diff = netMs / 60_000;
        if (diff >= 0 && diff < 24 * 60 * 14) durations.push(diff);
      }
    }
    const avgDuration =
      durations.length > 0
        ? durations.reduce((a, b) => a + b, 0) / durations.length
        : null;

    return {
      total,
      done,
      inProgress,
      todo,
      avgDuration,
    };
  }, [filteredTasks]);

  // Department stats
  const deptStats = useMemo(() => {
    return visibleDepartments
      .map((dept) => {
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
        const staffCount = activeEmployees.filter((u) => {
          if (u.department === dept.id) return true;
          const extras = parseExtraDepartments(
            u.secondary_department,
            u.department
          );
          return extras.length <= 2 && userHasDepartment(u, dept.id);
        }).length;

        return {
          dept,
          total,
          todo,
          inProgress,
          done,
          active,
          urgent,
          staffCount,
        };
      })
      .sort((a, b) => b.active - a.active || b.total - a.total);
  }, [visibleDepartments, filteredTasks, activeEmployees]);

  // Per-employee stats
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
        const presence = formatPresenceLabel(emp.last_seen_at);

        const durations: number[] = [];
        for (const t of empTasks) {
          if (t.status === "done" && t.started_at && t.completed_at) {
            const netMs = Math.max(
              0,
              new Date(t.completed_at).getTime() -
                new Date(t.started_at).getTime() -
                (t.paused_total_ms || 0)
            );
            const diff = netMs / 60_000;
            if (diff >= 0 && diff < 24 * 60 * 14) durations.push(diff);
          }
        }
        const avgMin =
          durations.length > 0
            ? durations.reduce((a, b) => a + b, 0) / durations.length
            : null;

        return {
          emp,
          total,
          todo,
          inProgress,
          done,
          active,
          avgMin,
          presence,
        };
      })
      .sort((a, b) => b.active - a.active || b.done - a.done);
  }, [activeEmployees, filteredTasks]);

  const visibleEmployees = useMemo(() => {
    if (deptFilter === "all") return employeeStats;
    const target = deptFilter as DepartmentId;
    return employeeStats.filter((e) => {
      if (e.emp.department === target) return true;
      const extras = parseExtraDepartments(
        e.emp.secondary_department,
        e.emp.department
      );
      return extras.length <= 2 && userHasDepartment(e.emp, target);
    });
  }, [employeeStats, deptFilter]);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/35 backdrop-blur-md p-0 sm:p-4">
      <div className="w-full sm:max-w-7xl glass-modal rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-zinc-900 text-white flex items-center justify-center">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-zinc-900">
                {isAdmin ? "Статистика команди" : "Завантаженість команди"}
              </h2>
              <p className="text-xs text-zinc-500">
                {isAdmin
                  ? "Черга, робота, виконані задачі та статус онлайн по всіх відділах"
                  : "Черга, робота та статус колег по відділах (окрім бухгалтерії)"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => loadWorkload(true)}
              disabled={refreshing}
              title="Оновити дані"
              className="p-2 rounded-xl text-zinc-500 hover:text-zinc-800 hover:bg-white/70"
            >
              <RefreshCw
                className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`}
              />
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
              Відділи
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
              Працівники ({activeEmployees.length})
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
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-zinc-500 text-sm">
              <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
              Завантажуємо актуальні дані...
            </div>
          ) : error ? (
            <div className="py-10 text-center text-sm text-rose-600">
              {error}
            </div>
          ) : (
            <>
              {/* 4 Summary Cards */}
              {canSeeAlerts && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    Контроль дедлайнів та терміновості
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { key: "urgent" as const, label: "Термінові", count: alertGroups.urgent.length, activeCls: "bg-rose-600 text-white border-rose-600", idleCls: "bg-white text-rose-700 border-rose-200" },
                      { key: "overdue" as const, label: "Протерміновані", count: alertGroups.overdue.length, activeCls: "bg-red-700 text-white border-red-700", idleCls: "bg-white text-red-700 border-red-200" },
                      { key: "today" as const, label: "Дедлайн сьогодні", count: alertGroups.today.length, activeCls: "bg-amber-600 text-white border-amber-600", idleCls: "bg-white text-amber-800 border-amber-200" },
                      { key: "stale" as const, label: "В роботі > 3 днів", count: alertGroups.stale.length, activeCls: "bg-indigo-600 text-white border-indigo-600", idleCls: "bg-white text-indigo-700 border-indigo-200" },
                    ].map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setAlertTab(item.key)}
                        className={`px-3 py-2 rounded-xl border text-left transition ${
                          alertTab === item.key ? item.activeCls : item.idleCls
                        }`}
                      >
                        <div className="text-[11px] font-medium opacity-90">{item.label}</div>
                        <div className="text-lg font-bold">{item.count}</div>
                      </button>
                    ))}
                  </div>
                  <div className="max-h-48 overflow-y-auto divide-y divide-slate-200/70 rounded-xl border border-slate-200 bg-white">
                    {alertGroups[alertTab].length === 0 ? (
                      <div className="p-3 text-xs text-slate-400 text-center">
                        Задач у цій категорії немає
                      </div>
                    ) : (
                      alertGroups[alertTab].map((t) => {
                        const emp = users.find((u) => u.id === t.assigned_to);
                        const dept = DEPARTMENT_MAP[t.department];
                        return (
                          <div
                            key={t.id}
                            className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-800 truncate">
                                {t.title}
                              </div>
                              <div className="text-slate-500">
                                {emp?.full_name ?? "Не призначено"} · {dept?.name ?? t.department}
                              </div>
                            </div>
                            {t.due_date && (
                              <span className="shrink-0 text-[11px] text-slate-500 font-mono">
                                {new Date(t.due_date).toLocaleDateString("uk-UA")}
                              </span>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* Реєстр задач (таблиця як у Excel) */}
              <div className="rounded-2xl border border-slate-300 bg-white overflow-hidden shadow-xs">
                <div className="px-4 py-3 bg-[#1E4D5C] text-white flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wide">
                      Реєстр прострочених дедлайнів та задач
                    </div>
                    <div className="text-[11px] text-slate-200">
                      Всього: {tasks.length} · Прострочено (&gt; 0 дн.): {alertGroups.overdue.length} · В роботі: {tasks.filter((t) => t.status === "in_progress").length} · Виконано: {tasks.filter((t) => t.status === "done").length} · Середнє прострочення:{" "}
                      {alertGroups.overdue.length > 0
                        ? (
                            alertGroups.overdue.reduce((sum, t) => {
                              const d = Math.max(0, Math.floor((Date.now() - new Date(t.due_date!).getTime()) / 86400000));
                              return sum + d;
                            }, 0) / alertGroups.overdue.length
                          ).toFixed(1)
                        : "0.0"}{" "}
                      дн.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const rows = [
                        ["№", "Назва задачі", "Відділ", "Виконавець", "Створено", "Взято в роботу", "Плановий дедлайн", "Фактично виконано", "Днів прострочення", "Статус"],
                        ...tasks
                          .map((t, idx) => {
                            const emp = users.find((u) => u.id === t.assigned_to)?.full_name ?? "";
                            const dept = DEPARTMENT_MAP[t.department]?.name ?? t.department;
                            const refEnd = t.completed_at ? new Date(t.completed_at).getTime() : Date.now();
                            const overdueDays =
                              t.due_date && refEnd > new Date(t.due_date).getTime()
                                ? Math.max(0, Math.floor((refEnd - new Date(t.due_date).getTime()) / 86400000))
                                : 0;
                            const statusLabel =
                              t.status === "in_progress" ? "В роботі" : t.status === "todo" ? "В черзі" : "Виконано";
                            return [
                              String(idx + 1),
                              t.title,
                              dept,
                              emp,
                              new Date(t.created_at).toLocaleDateString("uk-UA"),
                              t.started_at ? new Date(t.started_at).toLocaleDateString("uk-UA") : "",
                              t.due_date ? new Date(t.due_date).toLocaleDateString("uk-UA") : "",
                              t.completed_at ? new Date(t.completed_at).toLocaleDateString("uk-UA") : "",
                              String(overdueDays),
                              statusLabel,
                            ];
                          }),
                      ];
                      const csv = "\uFEFF" + rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(";")).join("\n");
                      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `reestr-zadach-${new Date().toISOString().slice(0, 10)}.csv`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition"
                  >
                    Експорт Excel (CSV)
                  </button>
                </div>
                <div className="px-4 py-2.5 bg-[#E4EEF0] border-b border-slate-200 flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={regSearch}
                    onChange={(e) => setRegSearch(e.target.value)}
                    placeholder="Пошук за назвою або виконавцем..."
                    className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#1E4D5C]"
                  />
                  <select
                    value={regDept}
                    onChange={(e) => setRegDept(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-700"
                  >
                    <option value="all">Усі відділи</option>
                    {DEPARTMENTS.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none px-2">
                    <input
                      type="checkbox"
                      checked={regOnlyOverdue}
                      onChange={(e) => setRegOnlyOverdue(e.target.checked)}
                      className="rounded border-slate-300 text-rose-600"
                    />
                    Тільки прострочені
                  </label>
                </div>
                <div className="overflow-x-auto max-h-96">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-[#1E4D5C] text-white sticky top-0">
                      <tr>
                        <th className="px-3 py-2 font-semibold">№</th>
                        <th className="px-3 py-2 font-semibold">Назва задачі</th>
                        <th className="px-3 py-2 font-semibold">Відділ</th>
                        <th className="px-3 py-2 font-semibold">Виконавець</th>
                        <th className="px-3 py-2 font-semibold">Створено</th>
                        <th className="px-3 py-2 font-semibold">Взято в роботу</th>
                        <th className="px-3 py-2 font-semibold">Плановий дедлайн</th>
                        <th className="px-3 py-2 font-semibold">Фактично виконано</th>
                        <th className="px-3 py-2 font-semibold">Днів прострочення</th>
                        <th className="px-3 py-2 font-semibold">Статус</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {tasks
                        .filter((t) => {
                          if (regDept !== "all" && t.department !== regDept) return false;
                          const refEnd = t.completed_at ? new Date(t.completed_at).getTime() : Date.now();
                          const overdueDays =
                            t.due_date && refEnd > new Date(t.due_date).getTime()
                              ? Math.max(0, Math.floor((refEnd - new Date(t.due_date).getTime()) / 86400000))
                              : 0;
                          if (regOnlyOverdue && overdueDays === 0) return false;
                          if (regSearch.trim()) {
                            const q = regSearch.trim().toLowerCase();
                            const emp = (users.find((u) => u.id === t.assigned_to)?.full_name ?? "").toLowerCase();
                            if (!t.title.toLowerCase().includes(q) && !emp.includes(q)) return false;
                          }
                          return true;
                        })
                        .map((t, idx) => {
                          const emp = users.find((u) => u.id === t.assigned_to)?.full_name ?? "—";
                          const dept = DEPARTMENT_MAP[t.department]?.name ?? t.department;
                          const refEnd = t.completed_at ? new Date(t.completed_at).getTime() : Date.now();
                          const overdueDays =
                            t.due_date && refEnd > new Date(t.due_date).getTime()
                              ? Math.max(0, Math.floor((refEnd - new Date(t.due_date).getTime()) / 86400000))
                              : 0;
                          return (
                            <tr key={t.id} className="even:bg-[#F2F6F7] hover:bg-blue-50/50">
                              <td className="px-3 py-2 text-slate-400">{idx + 1}</td>
                              <td className="px-3 py-2 font-medium text-slate-800 max-w-[260px] truncate">{t.title}</td>
                              <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{dept}</td>
                              <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{emp}</td>
                              <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{new Date(t.created_at).toLocaleDateString("uk-UA")}</td>
                              <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{t.started_at ? new Date(t.started_at).toLocaleDateString("uk-UA") : "—"}</td>
                              <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{t.due_date ? new Date(t.due_date).toLocaleDateString("uk-UA") : "—"}</td>
                              <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{t.completed_at ? new Date(t.completed_at).toLocaleDateString("uk-UA") : "—"}</td>
                              <td className="px-3 py-2 whitespace-nowrap">
                                {overdueDays > 0 ? (
                                  <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-bold">{overdueDays}</span>
                                ) : (
                                  <span className="text-slate-400">0</span>
                                )}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap">
                                <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${t.status === "in_progress" ? "bg-blue-100 text-blue-800" : t.status === "done" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>
                                  {t.status === "in_progress" ? "В роботі" : t.status === "done" ? "Виконано" : "В черзі"}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-2xl bg-white/80 border border-white">
                  <div className="text-[11px] font-medium text-zinc-500">
                    У черзі (Виконати)
                  </div>
                  <div className="mt-1 text-2xl font-bold text-zinc-800">
                    {summary.todo}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-white/80 border border-white">
                  <div className="text-[11px] font-medium text-zinc-500">
                    Зараз у роботі
                  </div>
                  <div className="mt-1 text-2xl font-bold text-sky-700">
                    {summary.inProgress}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-white/80 border border-white">
                  <div className="text-[11px] font-medium text-zinc-500">
                    Готово
                  </div>
                  <div className="mt-1 text-2xl font-bold text-emerald-700">
                    {summary.done}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-white/80 border border-white">
                  <div className="text-[11px] font-medium text-zinc-500">
                    Середній час
                  </div>
                  <div className="mt-1 text-2xl font-bold text-zinc-900">
                    {formatAvgMinutes(summary.avgDuration)}
                  </div>
                  <div className="mt-1 text-[10px] text-zinc-400 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    від «В роботу» до «Готово»
                  </div>
                </div>
              </div>

              {tab === "overview" && (
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-zinc-900">
                    Завантаженість по відділах
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {deptStats.map((row) => (
                      <div
                        key={row.dept.id}
                        className="p-3.5 rounded-2xl bg-white/80 border border-white space-y-2.5"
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
                          <span className="text-xs font-medium text-zinc-500 shrink-0">
                            Всього: {row.total}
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
                              />
                              <div
                                className="h-full bg-sky-500"
                                style={{
                                  width: `${(row.inProgress / row.total) * 100}%`,
                                }}
                              />
                              <div
                                className="h-full bg-zinc-400"
                                style={{
                                  width: `${(row.todo / row.total) * 100}%`,
                                }}
                              />
                            </>
                          )}
                        </div>

                        <div className="flex items-center justify-between text-xs text-zinc-600">
                          <span>
                            Черга: <b>{row.todo}</b> · Робота:{" "}
                            <b className="text-sky-700">{row.inProgress}</b> ·
                            Готово:{" "}
                            <b className="text-emerald-700">{row.done}</b>
                          </span>
                          {row.urgent > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-rose-600 font-semibold text-[11px]">
                              <Flame className="w-3 h-3" />
                              {row.urgent}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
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
                      {visibleDepartments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="divide-y divide-zinc-200/60 rounded-2xl bg-white/80 border border-white overflow-hidden">
                    {visibleEmployees.map((item) => {
                      const dept = DEPARTMENT_MAP[item.emp.department];
                      return (
                        <div
                          key={item.emp.id}
                          className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  item.presence.online
                                    ? "bg-emerald-500 animate-pulse"
                                    : "bg-zinc-300"
                                }`}
                              />
                              <span className="font-semibold text-sm text-zinc-900 truncate">
                                {item.emp.full_name}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-zinc-500">
                              {dept && (
                                <span
                                  className={`px-2 py-0.5 rounded-full font-medium ${dept.badgeBg} ${dept.badgeText}`}
                                >
                                  {dept.shortName}
                                </span>
                              )}
                              <span
                                className={
                                  item.presence.online
                                    ? "text-emerald-700 font-medium"
                                    : "text-zinc-500"
                                }
                              >
                                {item.presence.label}
                              </span>
                              <span>·</span>
                              <span>
                                Сер. час: {formatAvgMinutes(item.avgMin)}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-4 text-xs shrink-0">
                            <div className="text-center min-w-[44px]">
                              <div className="font-bold text-zinc-700">
                                {item.todo}
                              </div>
                              <div className="text-[10px] text-zinc-400">
                                Черга
                              </div>
                            </div>
                            <div className="text-center min-w-[44px]">
                              <div className="font-bold text-sky-700">
                                {item.inProgress}
                              </div>
                              <div className="text-[10px] text-zinc-400">
                                Робота
                              </div>
                            </div>
                            <div className="text-center min-w-[44px]">
                              <div className="font-bold text-emerald-700 flex items-center justify-center gap-0.5">
                                <CheckCircle2 className="w-3 h-3" />
                                {item.done}
                              </div>
                              <div className="text-[10px] text-zinc-400">
                                Готово
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
