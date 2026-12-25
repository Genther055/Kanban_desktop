"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  Loader2,
  Package,
  Search,
  X,
} from "lucide-react";
import {
  ORDER_STATUS_META,
  ProductionOrder,
  ProductionState,
} from "@/lib/production-types";

export function OrdersTrackerModal({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<ProductionState | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("active");
  const [personFilter, setPersonFilter] = useState<string>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/production", { cache: "no-store" });
        const data = await res.json();
        if (!cancelled && res.ok && data.state) {
          setState(data.state);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const doneByOrderItem = useMemo(() => {
    const map = new Map<string, number>();
    if (!state) return map;
    for (const s of state.statistics) {
      const k = `${s.order_id}::${s.order_item_id}`;
      map.set(k, (map.get(k) || 0) + s.amount);
    }
    return map;
  }, [state]);

  const peopleInOrders = useMemo(() => {
    if (!state) return [];
    const set = new Set<string>();
    for (const o of state.orders) {
      if (o.manager) set.add(o.manager);
      if (o.designer) set.add(o.designer);
    }
    return Array.from(set).sort();
  }, [state]);

  const kpis = useMemo(() => {
    if (!state) return { active: 0, inProcess: 0, pending: 0, done: 0 };
    const orders = state.orders;
    return {
      active: orders.filter((o) => o.status !== "completed" && o.status !== "cancelled").length,
      inProcess: orders.filter((o) => o.status === "in_process").length,
      pending: orders.filter((o) => o.status === "pending").length,
      done: orders.filter((o) => o.status === "done").length,
    };
  }, [state]);

  const filteredOrders = useMemo(() => {
    if (!state) return [];
    const q = query.trim().toLowerCase();
    return state.orders.filter((o) => {
      if (statusFilter === "active") {
        if (o.status === "completed" || o.status === "cancelled") return false;
      } else if (statusFilter !== "all" && o.status !== statusFilter) {
        return false;
      }
      if (
        personFilter !== "all" &&
        o.manager !== personFilter &&
        o.designer !== personFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        o.name.toLowerCase().includes(q) ||
        o.customer.toLowerCase().includes(q) ||
        o.product.toLowerCase().includes(q) ||
        (o.manager || "").toLowerCase().includes(q) ||
        (o.designer || "").toLowerCase().includes(q)
      );
    });
  }, [state, query, statusFilter, personFilter]);

  function getOrderStats(order: ProductionOrder) {
    const totalPlan = order.items.reduce((a, i) => a + i.amount, 0);
    const totalDone = order.items.reduce(
      (a, i) => a + (doneByOrderItem.get(`${order.id}::${i.id}`) || 0),
      0
    );
    const pct =
      totalPlan > 0 ? Math.min(100, Math.round((totalDone / totalPlan) * 100)) : 0;
    const currentStep = order.items.find(
      (i) => (doneByOrderItem.get(`${order.id}::${i.id}`) || 0) < i.amount
    );
    const doneSteps = order.items.filter(
      (i) => (doneByOrderItem.get(`${order.id}::${i.id}`) || 0) >= i.amount
    ).length;
    return { pct, currentStep, doneSteps, totalSteps: order.items.length };
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[90vh] bg-white rounded-2xl shadow-2xl border border-zinc-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-zinc-900 text-white flex items-center justify-center shrink-0">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-zinc-900">
                Реєстр замовлень
              </h2>
              <p className="text-xs text-zinc-500">
                Натисніть на рядок замовлення, щоб побачити всі деталі та етапи
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href="/production"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 text-xs font-semibold transition"
            >
              <span>Додати / керувати нарядами</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* KPI Bar */}
        <div className="px-5 py-3 bg-zinc-50 border-b border-zinc-200 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="bg-white rounded-xl border border-zinc-200 px-3 py-2">
            <div className="text-[11px] text-zinc-500 font-medium">Активні</div>
            <div className="text-lg font-bold text-zinc-900">{kpis.active}</div>
          </div>
          <div className="bg-white rounded-xl border border-blue-200 px-3 py-2">
            <div className="text-[11px] text-blue-600 font-medium">В роботі</div>
            <div className="text-lg font-bold text-blue-700">{kpis.inProcess}</div>
          </div>
          <div className="bg-white rounded-xl border border-zinc-200 px-3 py-2">
            <div className="text-[11px] text-zinc-500 font-medium">Очікують</div>
            <div className="text-lg font-bold text-zinc-700">{kpis.pending}</div>
          </div>
          <div className="bg-white rounded-xl border border-emerald-200 px-3 py-2">
            <div className="text-[11px] text-emerald-600 font-medium">Готові</div>
            <div className="text-lg font-bold text-emerald-700">{kpis.done}</div>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="px-5 py-3 border-b border-zinc-200 flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Пошук: № наряду, замовник, продукція..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-zinc-50 border border-zinc-200 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <select
            value={personFilter}
            onChange={(e) => setPersonFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-zinc-50 border border-zinc-200 text-xs sm:text-sm font-medium text-zinc-700 max-w-[200px]"
          >
            <option value="all">Усі менеджери / дизайнери</option>
            {peopleInOrders.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-zinc-50 border border-zinc-200 text-xs sm:text-sm font-medium text-zinc-700"
          >
            <option value="active">Тільки активні</option>
            <option value="all">Усі замовлення</option>
            <option value="pending">Очікують</option>
            <option value="in_process">В роботі</option>
            <option value="done">Готові</option>
            <option value="completed">Завершені</option>
          </select>
        </div>

        {/* Orders Table */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="py-16 flex items-center justify-center gap-2 text-sm text-zinc-500">
              <Loader2 className="w-5 h-5 animate-spin" />
              Завантаження реєстру замовлень...
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="py-16 text-center text-sm text-zinc-500">
              Замовлень за цим фільтром не знайдено.
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-zinc-50 border-b border-zinc-200 text-[11px] uppercase tracking-wide text-zinc-500">
                <tr>
                  <th className="py-2.5 pl-5 pr-2">Наряд</th>
                  <th className="py-2.5 px-2">Замовник / Продукція</th>
                  <th className="py-2.5 px-2 hidden md:table-cell">Відповідальні</th>
                  <th className="py-2.5 px-2">Де зараз</th>
                  <th className="py-2.5 px-2 text-right">Готовність</th>
                  <th className="py-2.5 pl-2 pr-5 text-right">Строк здачі</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-xs sm:text-sm">
                {filteredOrders.map((order) => {
                  const meta = ORDER_STATUS_META[order.status];
                  const { pct, currentStep, doneSteps, totalSteps } =
                    getOrderStats(order);
                  const isExpanded = expandedId === order.id;

                  return (
                    <React.Fragment key={order.id}>
                      <tr
                        onClick={() =>
                          setExpandedId(isExpanded ? null : order.id)
                        }
                        className={`cursor-pointer transition ${
                          isExpanded ? "bg-indigo-50/50" : "hover:bg-zinc-50"
                        }`}
                      >
                        <td className="py-3 pl-5 pr-2 align-top whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
                            )}
                            <div>
                              <div className="font-bold text-zinc-900">
                                {order.name}
                              </div>
                              <span
                                className={`inline-block mt-0.5 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${meta.bg} ${meta.text} ${meta.border}`}
                              >
                                {meta.label}
                              </span>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-2 align-top">
                          <div className="font-semibold text-zinc-900 line-clamp-1">
                            {order.product}
                          </div>
                          <div className="text-xs text-zinc-500">
                            {order.customer} · Тираж: <strong>{order.amount}</strong>
                          </div>
                        </td>

                        <td className="py-3 px-2 align-top hidden md:table-cell text-xs text-zinc-600">
                          {order.manager && (
                            <div>
                              Мен.:{" "}
                              <strong className="text-zinc-800">
                                {order.manager.split(" ")[0]}
                              </strong>
                            </div>
                          )}
                          {order.designer && (
                            <div>
                              Диз.:{" "}
                              <strong className="text-zinc-800">
                                {order.designer.split(" ")[0]}
                              </strong>
                            </div>
                          )}
                          {!order.manager && !order.designer && "—"}
                        </td>

                        <td className="py-3 px-2 align-top">
                          {currentStep ? (
                            <div>
                              <div className="font-semibold text-indigo-700 line-clamp-1">
                                {currentStep.service_name}
                              </div>
                              <div className="text-[11px] text-zinc-500">
                                {currentStep.assigned_user_names?.length
                                  ? currentStep.assigned_user_names
                                      .map((n) => n.split(" ")[0])
                                      .join(", ")
                                  : "Не призначено"}
                              </div>
                            </div>
                          ) : (
                            <span className="text-emerald-700 font-semibold">
                              Усі етапи виконано
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-2 align-top text-right whitespace-nowrap">
                          <div className="font-bold text-zinc-900">{pct}%</div>
                          <div className="text-[11px] text-zinc-500">
                            {doneSteps}/{totalSteps} ет.
                          </div>
                        </td>

                        <td className="py-3 pl-2 pr-5 align-top text-right whitespace-nowrap">
                          <span className="inline-block px-2 py-0.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold">
                            {order.date_finish}
                          </span>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-zinc-50/70">
                          <td colSpan={6} className="px-5 py-3.5 border-b border-zinc-200">
                            <div className="space-y-2">
                              <div className="text-xs font-bold text-zinc-700">
                                Етапи виробництва:
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                {order.items.map((item, idx) => {
                                  const done =
                                    doneByOrderItem.get(`${order.id}::${item.id}`) || 0;
                                  const isDone = done >= item.amount;
                                  const isCurrent = currentStep?.id === item.id;
                                  return (
                                    <div
                                      key={item.id}
                                      className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                                        isDone
                                          ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                                          : isCurrent
                                            ? "bg-blue-50 border-blue-300 text-blue-950"
                                            : "bg-white border-zinc-200 text-zinc-700"
                                      }`}
                                    >
                                      <div className="min-w-0">
                                        <div className="font-semibold truncate">
                                          {idx + 1}. {item.service_name}
                                        </div>
                                        <div className="text-[11px] opacity-75 truncate">
                                          {item.assigned_user_names?.length
                                            ? item.assigned_user_names.join(", ")
                                            : "Виконавець не призначений"}
                                        </div>
                                      </div>
                                      <div className="flex items-center gap-1.5 shrink-0 font-bold">
                                        <span>
                                          {done}/{item.amount}
                                        </span>
                                        {isDone ? (
                                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                        ) : isCurrent ? (
                                          <Clock className="w-3.5 h-3.5 text-blue-600" />
                                        ) : null}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
