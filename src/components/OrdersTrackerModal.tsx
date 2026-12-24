"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ExternalLink, Loader2, Package, Search, X } from "lucide-react";
import {
  ORDER_STATUS_META,
  ProductionState,
} from "@/lib/production-types";

export function OrdersTrackerModal({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<ProductionState | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("active");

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

  const filteredOrders = useMemo(() => {
    if (!state) return [];
    const q = query.trim().toLowerCase();
    return state.orders.filter((o) => {
      if (statusFilter === "active") {
        if (o.status === "completed" || o.status === "cancelled") return false;
      } else if (statusFilter !== "all" && o.status !== statusFilter) {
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
  }, [state, query, statusFilter]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] bg-white rounded-2xl shadow-2xl border border-zinc-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-zinc-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center">
              <Package className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-zinc-900">
                Замовлення у виробництві
              </h2>
              <p className="text-[11px] text-zinc-500">
                Статус і стадії виконання (прев&apos;ю для ІТ розробника)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/production"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 text-xs font-semibold transition"
            >
              <span>Керувати / + Фото наряду</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search + Filter */}
        <div className="px-4 py-2.5 border-b border-zinc-100 bg-zinc-50/70 flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Пошук за № наряду, клієнтом, продукцією, дизайнером..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-zinc-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl bg-white border border-zinc-200 text-xs font-medium text-zinc-700"
          >
            <option value="active">Активні</option>
            <option value="all">Усі</option>
            <option value="pending">Очікують</option>
            <option value="in_process">В роботі</option>
            <option value="done">Готові</option>
            <option value="completed">Завершені</option>
          </select>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-zinc-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              Завантаження замовлень...
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              Замовлень не знайдено.
            </div>
          ) : (
            filteredOrders.map((order) => {
              const meta = ORDER_STATUS_META[order.status];
              const totalPlan = order.items.reduce((a, i) => a + i.amount, 0);
              const totalDone = order.items.reduce(
                (a, i) => a + (doneByOrderItem.get(`${order.id}::${i.id}`) || 0),
                0
              );
              const pct =
                totalPlan > 0
                  ? Math.min(100, Math.round((totalDone / totalPlan) * 100))
                  : 0;
              const currentStep = order.items.find(
                (i) => (doneByOrderItem.get(`${order.id}::${i.id}`) || 0) < i.amount
              );

              return (
                <div
                  key={order.id}
                  className="rounded-2xl border border-zinc-200 bg-white p-3.5 space-y-2.5 shadow-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-zinc-900">
                          {order.name}
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${meta.bg} ${meta.text} ${meta.border}`}
                        >
                          {meta.label}
                        </span>
                        {order.manager && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200 font-medium">
                            Менеджер: {order.manager.split(" ")[0]}
                          </span>
                        )}
                        {order.designer && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 font-medium">
                            Дизайнер: {order.designer.split(" ")[0]}
                          </span>
                        )}
                      </div>
                      <p className="text-xs sm:text-sm text-zinc-800 mt-0.5 font-medium">
                        {order.product}
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        Замовник: {order.customer} · Тираж: {order.amount} · Дедлайн: {order.date_finish}
                      </p>
                      {currentStep && (
                        <p className="text-[11px] text-indigo-700 font-semibold mt-0.5">
                          Зараз на етапі: {currentStep.service_name}
                          {currentStep.assigned_user_names?.length
                            ? ` (${currentStep.assigned_user_names.map((n) => n.split(" ")[0]).join(", ")})`
                            : ""}
                        </p>
                      )}
                    </div>
                    <div className="text-right">
                      <span className="text-sm font-bold text-indigo-700">
                        {pct}%
                      </span>
                    </div>
                  </div>

                  <div className="w-full h-1.5 bg-zinc-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {order.items.map((item) => {
                      const done =
                        doneByOrderItem.get(`${order.id}::${item.id}`) || 0;
                      const isDone = done >= item.amount;
                      const isStarted = done > 0 && !isDone;
                      return (
                        <span
                          key={item.id}
                          className={`text-[11px] px-2 py-1 rounded-lg border ${
                            isDone
                              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                              : isStarted
                                ? "bg-blue-50 border-blue-200 text-blue-800"
                                : "bg-zinc-50 border-zinc-200 text-zinc-700"
                          }`}
                        >
                          {item.service_name}:{" "}
                          <strong>
                            {done}/{item.amount}
                          </strong>
                          {item.assigned_user_names &&
                            item.assigned_user_names.length > 0 && (
                              <span className="ml-1 opacity-80">
                                ({item.assigned_user_names
                                  .map((n) => n.split(" ")[0])
                                  .join(", ")})
                              </span>
                            )}
                        </span>
                      );
                    })}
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
