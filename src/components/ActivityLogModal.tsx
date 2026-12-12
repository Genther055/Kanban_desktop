"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  X,
  History,
  Trash2,
  PlusCircle,
  ArrowRightLeft,
  Pencil,
  RefreshCw,
  RotateCcw,
  Check,
} from "lucide-react";
import {
  ActivityAction,
  ActivityLogRecord,
  DEPARTMENT_MAP,
  DEPARTMENTS,
  SafeUser,
} from "@/lib/types";
import { formatFullDateTime } from "@/lib/time";

interface ActivityLogModalProps {
  currentUser: SafeUser;
  onClose: () => void;
  onRestored: () => void;
}

const ACTION_META: Record<
  ActivityAction,
  {
    label: string;
    bg: string;
    text: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  deleted: {
    label: "Видалено",
    bg: "bg-rose-100",
    text: "text-rose-700",
    icon: Trash2,
  },
  created: {
    label: "Створено",
    bg: "bg-blue-100",
    text: "text-blue-700",
    icon: PlusCircle,
  },
  moved: {
    label: "Переміщено",
    bg: "bg-emerald-100",
    text: "text-emerald-700",
    icon: ArrowRightLeft,
  },
  edited: {
    label: "Змінено",
    bg: "bg-amber-100",
    text: "text-amber-700",
    icon: Pencil,
  },
};

export function ActivityLogModal({
  currentUser,
  onClose,
  onRestored,
}: ActivityLogModalProps) {
  const [logs, setLogs] = useState<ActivityLogRecord[]>([]);
  const [tableMissing, setTableMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [restoredIds, setRestoredIds] = useState<Record<string, boolean>>({});
  const [actionFilter, setActionFilter] = useState<"all" | ActivityAction>(
    "all"
  );
  const [deptFilter, setDeptFilter] = useState<string>("all");
  const [search, setSearch] = useState("");

  async function loadLogs() {
    setLoading(true);
    try {
      const res = await fetch("/api/activity");
      if (res.ok) {
        const data = await res.json();
        setLogs(data.logs || []);
        setTableMissing(Boolean(data.tableMissing));
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadLogs();
  }, []);

  async function handleRestore(logId: string) {
    setRestoringId(logId);
    try {
      const res = await fetch("/api/activity/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ logId }),
      });
      if (res.ok) {
        setRestoredIds((prev) => ({ ...prev, [logId]: true }));
        onRestored();
        loadLogs();
      }
    } finally {
      setRestoringId(null);
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (actionFilter !== "all" && l.action !== actionFilter) return false;
      if (deptFilter !== "all" && l.department !== deptFilter) return false;
      if (
        q &&
        !l.task_title.toLowerCase().includes(q) &&
        !l.actor_name.toLowerCase().includes(q) &&
        !l.details.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [logs, actionFilter, deptFilter, search]);

  const deletedCount = useMemo(
    () => logs.filter((l) => l.action === "deleted").length,
    [logs]
  );

  const editedCount = useMemo(
    () => logs.filter((l) => l.action === "edited").length,
    [logs]
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/30 backdrop-blur-md p-0 sm:p-4">
      <div className="w-full sm:max-w-2xl glass-modal rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-blue-600" />
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              Журнал активності
            </h2>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={loadLogs}
              title="Оновити"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <RefreshCw
                className={`w-4 h-4 ${loading ? "animate-spin text-blue-600" : ""}`}
              />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setActionFilter("all")}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                actionFilter === "all"
                  ? "bg-slate-900 text-white"
                  : "bg-white border border-slate-200 text-slate-700"
              }`}
            >
              Усі ({logs.length})
            </button>
            <button
              type="button"
              onClick={() => setActionFilter("deleted")}
              className={`shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                actionFilter === "deleted"
                  ? "bg-rose-600 text-white"
                  : "bg-rose-50 border border-rose-200 text-rose-700"
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              Видалені ({deletedCount})
            </button>
            <button
              type="button"
              onClick={() => setActionFilter("edited")}
              className={`shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                actionFilter === "edited"
                  ? "bg-amber-600 text-white"
                  : "bg-amber-50 border border-amber-200 text-amber-800"
              }`}
            >
              <Pencil className="w-3.5 h-3.5" />
              Змінені ({editedCount})
            </button>
            <button
              type="button"
              onClick={() => setActionFilter("moved")}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                actionFilter === "moved"
                  ? "bg-emerald-600 text-white"
                  : "bg-white border border-slate-200 text-slate-700"
              }`}
            >
              Переміщені
            </button>
            <button
              type="button"
              onClick={() => setActionFilter("created")}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                actionFilter === "created"
                  ? "bg-blue-600 text-white"
                  : "bg-white border border-slate-200 text-slate-700"
              }`}
            >
              Створені
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Пошук за назвою задачі або працівником..."
              className="flex-1 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-sm"
            />
            {currentUser.role === "admin" && (
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-sm"
              >
                <option value="all">Усі відділи</option>
                {DEPARTMENTS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {tableMissing && (
            <div className="m-4 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              Таблиця <code className="font-mono">activity_logs</code> ще не
              створена в Supabase. Виконайте SQL-скрипт для журналу в SQL Editor
              Supabase.
            </div>
          )}

          {loading ? (
            <div className="p-8 text-center text-sm text-slate-400">
              Завантаження журналу...
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              Поки що немає записів
            </div>
          ) : (
            filtered.map((item) => {
              const meta = ACTION_META[item.action];
              const Icon = meta.icon;
              const dept = DEPARTMENT_MAP[item.department];
              return (
                <div
                  key={item.id}
                  className={`p-4 flex items-start gap-3 ${
                    item.action === "deleted" ? "bg-rose-50/40" : "bg-white"
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${meta.bg} ${meta.text}`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${meta.bg} ${meta.text}`}
                        >
                          {meta.label}
                        </span>
                        {dept && (
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${dept.badgeBg} ${dept.badgeText}`}
                          >
                            {dept.shortName}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-400 shrink-0">
                        {formatFullDateTime(item.created_at)}
                      </span>
                    </div>

                    <div
                      className={`text-sm font-semibold mt-1 break-words ${
                        item.action === "deleted"
                          ? "text-rose-900 line-through decoration-rose-400"
                          : "text-slate-900"
                      }`}
                    >
                      {item.task_title}
                    </div>

                    <div className="text-xs text-slate-600 mt-1">
                      <span className="font-medium text-slate-800">
                        {item.actor_name}
                      </span>
                      {item.details ? ` — ${item.details}` : ""}
                    </div>

                    {item.action === "deleted" && (
                      <div className="mt-2">
                        {restoredIds[item.id] ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg">
                            <Check className="w-3.5 h-3.5" />
                            Відновлено у «Виконати»
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={restoringId === item.id}
                            onClick={() => handleRestore(item.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 text-slate-700 text-xs font-semibold transition disabled:opacity-60"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            {restoringId === item.id
                              ? "Відновлення..."
                              : "Відновити"}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
