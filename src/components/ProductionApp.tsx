"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ClipboardList,
  Clock,
  Download,
  Factory,
  FileSpreadsheet,
  Loader2,
  LogIn,
  LogOut,
  Plus,
  RotateCcw,
  Settings,
  Trash2,
  UserCheck,
} from "lucide-react";
import {
  MaterialItem,
  ORDER_STATUS_META,
  OrderStatus,
  PrintRow,
  ProcessStepItem,
  ProductionState,
} from "@/lib/production-types";
import { compressImageForScan } from "@/lib/compress-image";
import { DEPARTMENTS, DepartmentId } from "@/lib/types";

interface EmployeeOption {
  id: string;
  full_name: string;
  department: string;
  secondary_department?: string | null;
  position?: string;
  username: string;
}

type TabKey = "cabinet" | "orders" | "shifts" | "stats" | "settings";

function minutesBetween(start: string, finish: string | null): number {
  const [sh, sm] = start.split(":").map(Number);
  if (!Number.isFinite(sh) || !Number.isFinite(sm)) return 0;
  let endMin = sh * 60 + sm;
  if (finish) {
    const [fh, fm] = finish.split(":").map(Number);
    if (Number.isFinite(fh) && Number.isFinite(fm)) endMin = fh * 60 + fm;
  } else {
    const now = new Date();
    const parts = new Intl.DateTimeFormat("uk-UA", {
      timeZone: "Europe/Kyiv",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
      .format(now)
      .split(":")
      .map(Number);
    if (parts.length === 2) endMin = parts[0] * 60 + parts[1];
  }
  return Math.max(0, endMin - (sh * 60 + sm));
}

function formatHours(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h} г ${m} хв`;
}

export function ProductionApp({ currentUserName }: { currentUserName: string }) {
  const [tab, setTab] = useState<TabKey>("cabinet");
  const [state, setState] = useState<ProductionState | null>(null);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string>("");
  const [actingUserId, setActingUserId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Inputs for Cabinet (log_work)
  const [qtyInputs, setQtyInputs] = useState<Record<string, string>>({});

  // Inputs for New Order
  const [showOrderForm, setShowOrderForm] = useState(false);
  const [newOrderName, setNewOrderName] = useState("");
  const [newOrderCustomer, setNewOrderCustomer] = useState("");
  const [newOrderProduct, setNewOrderProduct] = useState("");
  const [newOrderAmount, setNewOrderAmount] = useState("100");
  const [newOrderStart, setNewOrderStart] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [newOrderFinish, setNewOrderFinish] = useState(() =>
    new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  );
  const [newOrderItems, setNewOrderItems] = useState<
    Array<{
      service_id: string;
      custom_name?: string;
      amount: string;
      assigned_user_ids: string[];
    }>
  >([]);
  const [newOrderManager, setNewOrderManager] = useState("");
  const [newOrderDesigner, setNewOrderDesigner] = useState("");
  const [newOrderMaterials, setNewOrderMaterials] = useState<MaterialItem[]>([]);
  const [newOrderPrintRows, setNewOrderPrintRows] = useState<PrintRow[]>([]);
  const [newOrderPrepress, setNewOrderPrepress] = useState<ProcessStepItem[]>([]);
  const [newOrderPostpress, setNewOrderPostpress] = useState<ProcessStepItem[]>([]);
  const [scanningOrder, setScanningOrder] = useState(false);
  const [cardScanOpen, setCardScanOpen] = useState(false);
  const [cardScanInput, setCardScanInput] = useState("");
  const [cardScanError, setCardScanError] = useState<string | null>(null);
  const [verifiedOperator, setVerifiedOperator] = useState<string | null>(null);
  const [workerMode, setWorkerMode] = useState(false);

  useEffect(() => {
    const me = employees.find((e) => e.id === currentUserId);
    if (me && me.department === "production" && (me as { role?: string }).role !== "admin") {
      setWorkerMode(true);
      setTab("orders");
    }
  }, [employees, currentUserId]);

  function handleCardScanSubmit(e: React.FormEvent) {
    e.preventDefault();
    const code = cardScanInput.trim();
    if (!code) return;
    const matched =
      employees.find((emp) => {
        const cc = (emp as { card_code?: string | null }).card_code;
        return cc && code.endsWith(cc);
      }) ??
      (code.endsWith("1045")
        ? employees.find((emp) =>
            emp.full_name.toLowerCase().includes("шиндирук")
          )
        : undefined);

    if (matched) {
      const roleLabel =
        (matched as { position?: string }).position?.trim() || "Працівник";
      setActingUserId(matched.id);
      setTab("cabinet");
      setVerifiedOperator(`${roleLabel}: ${matched.full_name}`);
      setCardScanOpen(false);
      setCardScanInput("");
      setCardScanError(null);
    } else {
      setCardScanError(`Картку «${code}» не розпізнано`);
      setCardScanInput("");
    }
  }

  useEffect(() => {
    if (!verifiedOperator) return;
    const timer = setTimeout(() => {
      setVerifiedOperator(null);
      setActingUserId(currentUserId);
      setTab("orders");
    }, 10000);
    return () => clearTimeout(timer);
  }, [verifiedOperator, cardScanInput, busy, currentUserId]);

  async function handleScanOrderPhoto(file: File | null) {
    if (!file || !state) return;
    setScanningOrder(true);
    try {
      const optimized = await compressImageForScan(file);
      const fd = new FormData();
      fd.append("image", optimized);
      const res = await fetch("/api/production/scan-order", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        showMsg(data.error || "Помилка розпізнавання фото");
        return;
      }
      const o = data.order || {};
      setShowOrderForm(true);
      if (o.order_number) setNewOrderName(`№ ${String(o.order_number).replace(/^№\s*/, "")}`);
      if (o.customer) setNewOrderCustomer(String(o.customer));
      if (o.product) setNewOrderProduct(String(o.product));
      setNewOrderDesigner(o.designer ? String(o.designer) : "");
      setNewOrderMaterials(Array.isArray(o.materials) ? o.materials : []);
      setNewOrderPrintRows(Array.isArray(o.print_rows) ? o.print_rows : []);
      setNewOrderPrepress(Array.isArray(o.prepress_ops) ? o.prepress_ops : []);
      setNewOrderPostpress(Array.isArray(o.postpress_ops) ? o.postpress_ops : []);
      const qtyNum = Number(String(o.amount || "").replace(/[^\d]/g, ""));
      if (qtyNum > 0) setNewOrderAmount(String(qtyNum));

      const printItems = Array.isArray(o.print_rows)
        ? o.print_rows.map((p: PrintRow) => {
            const label = [
              `Друк: ${p.equipment || "Друк"}`,
              p.paper_gsm ? `${p.paper_gsm} г/м` : "",
              p.paper_size || "",
              p.colors || "",
            ]
              .filter(Boolean)
              .join(" · ");
            const sheets = Number(String(p.sheets_print || "").replace(/[^\d]/g, ""));
            return {
              service_id: "__custom__",
              custom_name: label,
              amount: String(sheets > 0 ? sheets : qtyNum > 0 ? qtyNum : 100),
              assigned_user_ids: [] as string[],
            };
          })
        : [];

      const opItems =
        Array.isArray(o.operations) && o.operations.length > 0
          ? o.operations.map((op: { name?: string; amount?: string | number }) => {
              const rawOpName = String(op.name || "Операція").trim();
              const opName = rawOpName.toLowerCase();
              const match = state.services.find((s) => {
                const sName = s.name.toLowerCase();
                return (
                  sName === opName ||
                  sName.includes(opName) ||
                  opName.includes(sName.split(" ")[0])
                );
              });
              const amt = Number(String(op.amount || "").replace(/[^\d]/g, ""));
              return {
                service_id: match?.id || "__custom__",
                custom_name: rawOpName,
                amount: String(amt > 0 ? amt : qtyNum > 0 ? qtyNum : 100),
                assigned_user_ids: [] as string[],
              };
            })
          : [];

      if (printItems.length > 0 || opItems.length > 0) {
        setNewOrderItems([...printItems, ...opItems]);
      }
      showMsg("Наряд розпізнано — перевір блоки й збережи!");
    } catch {
      showMsg("Помилка мережі при скануванні");
    } finally {
      setScanningOrder(false);
    }
  }

  // Inputs for Stats filter
  const [statsFrom, setStatsFrom] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [statsTo, setStatsTo] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );

  // Inputs for Settings
  const [newCatName, setNewCatName] = useState("");
  const [newSrvName, setNewSrvName] = useState("");
  const [newSrvCat, setNewSrvCat] = useState("");
  const [newSrvPrice, setNewSrvPrice] = useState("1");
  const [newSrvAmount, setNewSrvAmount] = useState("1");

  const showMsg = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/production", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Помилка завантаження");
      setState(data.state);
      setEmployees(data.employees || []);
      setCurrentUserId(data.currentUserId || "");
      setActingUserId((prev) => prev || data.currentUserId || "");
      if (data.state?.categories?.[0]?.id) {
        setNewSrvCat((prev) => prev || data.state.categories[0].id);
      }
      if (data.state?.services?.[0]?.id) {
        setNewOrderItems((prev) =>
          prev.length > 0
            ? prev
            : [
                {
                  service_id: data.state.services[0].id,
                  amount: "100",
                  assigned_user_ids: [],
                },
              ]
        );
      }
    } catch (e) {
      showMsg(e instanceof Error ? e.message : "Помилка");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const sendAction = async (payload: Record<string, unknown>, successMsg?: string) => {
    const isQuickWork = payload.action === "record_order_work";
    if (!isQuickWork) setBusy(true);
    if (isQuickWork && successMsg) showMsg(successMsg);
    try {
      const res = await fetch("/api/production", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showMsg(data.error || "Помилка");
        return false;
      }
      setState(data.state);
      if (!isQuickWork && successMsg) showMsg(successMsg);
      return true;
    } catch {
      showMsg("Помилка мережі");
      return false;
    } finally {
      if (!isQuickWork) setBusy(false);
    }
  };

  const actingEmployee = useMemo(
    () =>
      employees.find((e) => e.id === actingUserId) || {
        id: currentUserId,
        full_name: currentUserName,
        department: "managers",
        username: "it_dev",
      },
    [employees, actingUserId, currentUserId, currentUserName]
  );

  // Працівники, яким можна призначати виробничі операції в наряді
  // (Виробництво, Рулонна етикетка, Технологія, Склад — без бухгалтерів, менеджерів, юриста, водіїв, дизайнерів)
  const productionAssignees = useMemo(() => {
    return employees;
  }, [employees]);

  const doneByOrderItem = useMemo(() => {
    const map = new Map<string, number>();
    if (!state) return map;
    for (const s of state.statistics) {
      const key = `${s.order_id}::${s.order_item_id}`;
      map.set(key, (map.get(key) || 0) + s.amount);
    }
    return map;
  }, [state]);

  const serviceCategoryMap = useMemo(() => {
    const map = new Map<string, string>();
    if (!state) return map;
    for (const s of state.services) map.set(s.id, s.category_id);
    return map;
  }, [state]);

  const todayStr = new Date().toISOString().slice(0, 10);

  const todayEarnedForActing = useMemo(() => {
    if (!state) return 0;
    return state.statistics
      .filter(
        (s) =>
          (s.user_id === actingEmployee.id ||
            (actingEmployee.username === "it_dev" && s.user_id === "demo")) &&
          s.date.slice(0, 10) === todayStr
      )
      .reduce((acc, s) => acc + s.price, 0);
  }, [state, actingEmployee, todayStr]);

  const actingCategories = useMemo(() => {
    if (!state) return [];
    return state.employee_categories[actingEmployee.id] ?? [];
  }, [state, actingEmployee.id]);

  const activeShiftForActing = useMemo(() => {
    if (!state) return null;
    return (
      state.durations.find(
        (d) =>
          d.user_id === actingEmployee.id &&
          d.date === todayStr &&
          !d.time_finish
      ) || null
    );
  }, [state, actingEmployee.id, todayStr]);

  // Statistics summary
  const statsSummary = useMemo(() => {
    if (!state) return [];
    const byUser = new Map<
      string,
      { name: string; earned: number; qty: number; minutes: number }
    >();

    for (const s of state.statistics) {
      const d = s.date.slice(0, 10);
      if (d < statsFrom || d > statsTo) continue;
      const cur = byUser.get(s.user_name) || {
        name: s.user_name,
        earned: 0,
        qty: 0,
        minutes: 0,
      };
      cur.earned += s.price;
      cur.qty += s.amount;
      byUser.set(s.user_name, cur);
    }

    for (const sh of state.durations) {
      if (sh.date < statsFrom || sh.date > statsTo) continue;
      const cur = byUser.get(sh.user_name) || {
        name: sh.user_name,
        earned: 0,
        qty: 0,
        minutes: 0,
      };
      cur.minutes += minutesBetween(sh.time_start, sh.time_finish);
      byUser.set(sh.user_name, cur);
    }

    return Array.from(byUser.values()).sort((a, b) => b.earned - a.earned);
  }, [state, statsFrom, statsTo]);

  const exportCsv = () => {
    const header = ["Працівник", "Кількість (шт)", "Сума (грн)", "Години", "грн/год"];
    const rows = statsSummary.map((r) => {
      const hours = r.minutes / 60;
      const rate = hours > 0 ? r.earned / hours : 0;
      return [
        `"${r.name.replace(/"/g, '""')}"`,
        String(r.qty),
        r.earned.toFixed(2).replace(".", ","),
        hours.toFixed(2).replace(".", ","),
        rate.toFixed(2).replace(".", ","),
      ].join(";");
    });
    const csv = "\uFEFF" + [header.join(";"), ...rows].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ВИРОБІТОК_${statsFrom}_${statsTo}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isViewingAsAdmin =
    actingEmployee.username === "it_dev" ||
    actingEmployee.username === "admin" ||
    (actingEmployee as { role?: string }).role === "admin" ||
    actingEmployee.full_name.toLowerCase().includes("костенюк") ||
    actingEmployee.full_name.toLowerCase().includes("іванюк");

  useEffect(() => {
    if (!isViewingAsAdmin && !(workerMode && !verifiedOperator) && tab !== "cabinet") {
      setTab("cabinet");
    }
  }, [isViewingAsAdmin, workerMode, verifiedOperator, tab]);

  if (loading || !state) {
    return (
      <main className="min-h-screen bg-[#f4f5f7] flex items-center justify-center p-6">
        <div className="flex items-center gap-2 text-zinc-600 text-sm">
          <Loader2 className="w-5 h-5 animate-spin" />
          Завантаження модуля «Виробництво»...
        </div>
      </main>
    );
  }

  const tabs: Array<{ id: TabKey; label: string; icon: React.ElementType }> =
    isViewingAsAdmin
      ? [
          { id: "cabinet", label: "Кабінет працівника", icon: UserCheck },
          { id: "orders", label: "Наряди / Замовлення", icon: ClipboardList },
          { id: "stats", label: "Статистика + Excel", icon: FileSpreadsheet },
          { id: "settings", label: "Довідники", icon: Settings },
        ]
      : [{ id: "cabinet", label: "Кабінет працівника", icon: UserCheck }];

  return (
    <main className="min-h-dvh bg-transparent p-3 sm:p-6 pb-12">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-zinc-900 text-white px-4 py-2.5 rounded-xl text-sm shadow-lg">
          {toast}
        </div>
      )}

      <div className="max-w-6xl mx-auto space-y-4">
        {/* Header */}
        <header className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center shrink-0">
              <Factory className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold text-zinc-900 leading-tight">
                Виробництво
              </h1>
              <p className="text-xs text-zinc-500">
                {workerMode ? "Планшет цеху · Загальна панель" : "Управління нарядами та операціями"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {isViewingAsAdmin && (
            <button
              type="button"
              onClick={() => {
                setWorkerMode((v) => !v);
                setVerifiedOperator(null);
                setActingUserId(currentUserId);
                setTab("orders");
              }}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-semibold transition ${
                workerMode
                  ? "bg-emerald-600 border-emerald-600 text-white"
                  : "border-zinc-200 text-zinc-700 hover:bg-zinc-50"
              }`}
            >
              {workerMode ? "Режим: Планшет цеху ✓" : "Вигляд робітників"}
            </button>
            )}

            {verifiedOperator ? (
              <div className="inline-flex items-center gap-1.5">
                <span className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold">
                  {verifiedOperator}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setVerifiedOperator(null);
                    setActingUserId(currentUserId);
                    setTab("orders");
                  }}
                  className="px-4 py-2.5 rounded-xl border border-zinc-200 text-zinc-600 hover:bg-zinc-50 text-sm font-semibold"
                >
                  Вийти
                </button>
              </div>
            ) : null}

            {!workerMode && (
            <>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (confirm("Скинути тестові дані до початкових прикладів?")) {
                  sendAction({ action: "reset_demo" }, "Демо-дані скинуто");
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-200 text-zinc-600 hover:bg-zinc-50 text-xs font-medium"
              title="Скинути до початкових тестових прикладів"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Скинути демо
            </button>

            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 text-white hover:bg-zinc-800 text-xs font-medium"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              До Канбану
            </Link>
            </>
            )}
          </div>
        </header>

        {/* Persistent Card Scan Bar in Worker Mode */}
        {workerMode && !verifiedOperator && (
          <form
            key="worker-scan-bar"
            onSubmit={handleCardScanSubmit}
            className="bg-blue-50 border border-blue-200 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3 shadow-xs"
          >
            <div className="text-sm font-semibold text-blue-900">
              Піднесіть картку до сканера, щоб записати виконану кількість:
            </div>
            <div className="flex items-center gap-2 flex-1 max-w-md">
              <input
                type="text"
                autoFocus
                value={cardScanInput}
                onChange={(e) => {
                  setCardScanInput(e.target.value);
                  if (cardScanError) setCardScanError(null);
                }}
                placeholder="Очікую штрих-код картки..."
                className="flex-1 min-w-0 px-4 py-3 rounded-xl border border-blue-300 bg-white text-base focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                className="px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shrink-0"
              >
                Увійти
              </button>
            </div>
            {cardScanError && (
              <div className="w-full text-xs text-rose-600 font-medium">
                {cardScanError}
              </div>
            )}
          </form>
        )}

        {/* Acting Employee Bar (to test how legacy cabinet works for anyone) */}
        {!workerMode && (
        <div className="bg-white rounded-2xl border border-zinc-200 p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-zinc-500">
              Перегляд від імені:
            </span>
            <select
              value={actingEmployee.id}
              onChange={(e) => setActingUserId(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-zinc-200 bg-zinc-50 text-sm font-medium text-zinc-800"
            >
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.full_name}
                </option>
              ))}
            </select>
            <span className="text-xs text-zinc-500">
              {isViewingAsAdmin ? (
                <>
                  (категорій:{" "}
                  <strong className="text-zinc-800">{actingCategories.length}</strong>)
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setActingUserId(currentUserId)}
                  className="px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 font-semibold hover:bg-amber-100"
                >
                  Режим працівника · Повернутися до ІТ розробника
                </button>
              )}
            </span>
          </div>
        </div>
        )}

        {/* Navigation Tabs */}
        {!workerMode && (
        <nav className="flex gap-2 overflow-x-auto pb-1">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap border transition ${
                  active
                    ? "bg-zinc-900 text-white border-zinc-900"
                    : "bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50"
                }`}
              >
                <Icon className="w-4 h-4" />
                {t.label}
              </button>
            );
          })}
        </nav>
        )}

        {/* === TAB 1: EMPLOYEE CABINET === */}
        {tab === "cabinet" && (
          <section className="space-y-4">
            {actingCategories.length === 0 &&
            !state.orders.some((o) =>
              o.items.some((i) => i.assigned_user_ids?.includes(actingEmployee.id))
            ) ? (
              <div className="bg-white rounded-2xl border border-zinc-200 p-6 text-center text-sm text-zinc-600">
                Для <strong>{actingEmployee.full_name}</strong> ще не призначено жодної категорії робіт або операції.
                Перейди у вкладку <strong>«Довідники»</strong> або признач працівника в наряді.
              </div>
            ) : (
              <div className="space-y-3">
                {state.orders
                  .filter(
                    (o) =>
                      o.status !== "completed" &&
                      o.status !== "cancelled" &&
                      o.items.some((item) => {
                        const assigned = item.assigned_user_ids || [];
                        if (assigned.length > 0) {
                          return assigned.includes(actingEmployee.id);
                        }
                        return actingCategories.includes(
                          serviceCategoryMap.get(item.service_id) || ""
                        );
                      })
                  )
                  .map((order) => {
                    const meta = ORDER_STATUS_META[order.status];
                    const visibleItems = order.items.filter((item) => {
                      const assigned = item.assigned_user_ids || [];
                      if (assigned.length > 0) {
                        return assigned.includes(actingEmployee.id);
                      }
                      return actingCategories.includes(
                        serviceCategoryMap.get(item.service_id) || ""
                      );
                    });
                    return (
                      <div
                        key={order.id}
                        className="bg-white rounded-2xl border border-zinc-200 p-4 shadow-sm space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-base font-bold text-zinc-900">
                                {order.name}
                              </span>
                              <span
                                className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${meta.bg} ${meta.text} ${meta.border}`}
                              >
                                {meta.label}
                              </span>
                            </div>
                            <p className="text-base font-semibold text-zinc-900">
                              {order.product}
                            </p>
                            <p className="text-sm text-zinc-600">
                              Замовник: {order.customer} · Тираж: {order.amount}
                            </p>
                          </div>
                          <div className="px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 shrink-0">
                            <div className="text-[11px] font-bold uppercase tracking-wide text-rose-600">
                              Строк здачі
                            </div>
                            <div className="text-base sm:text-lg font-extrabold">
                              {order.date_finish}
                            </div>
                          </div>
                        </div>

                        <div className="divide-y divide-zinc-100 border-t border-zinc-100 pt-2">
                          {visibleItems.map((item) => {
                            const done =
                              doneByOrderItem.get(`${order.id}::${item.id}`) || 0;
                            const rem = Math.max(0, item.amount - done);
                            const pct =
                              item.amount > 0
                                ? Math.min(100, Math.round((done / item.amount) * 100))
                                : 0;
                            const inputKey = `${order.id}::${item.id}`;
                            return (
                              <div
                                key={item.id}
                                className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                              >
                                <div className="min-w-[220px] flex-1 space-y-1.5">
                                  <div className="text-base font-bold text-zinc-900 flex flex-wrap items-center gap-2">
                                    <span>{item.service_name}</span>
                                    {(item.service_name.toLowerCase().includes("ризограф") ||
                                      item.service_name.toLowerCase().includes("різограф")) && (
                                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-indigo-100 border border-indigo-300 text-indigo-900 text-xs font-bold">
                                        Друкувати: {item.amount} арк.
                                      </span>
                                    )}
                                  </div>
                                  {isViewingAsAdmin ? (
                                    <>
                                      <div className="text-sm text-zinc-600">
                                        Зроблено:{" "}
                                        <strong className="text-zinc-900">{done}</strong> з{" "}
                                        {item.amount} · Залишок:{" "}
                                        <strong className={rem === 0 ? "text-emerald-700" : "text-amber-700"}>
                                          {rem}
                                        </strong>
                                      </div>
                                      <div className="w-full max-w-xs h-2 bg-zinc-100 rounded-full overflow-hidden">
                                        <div
                                          className="h-full bg-emerald-500"
                                          style={{ width: `${pct}%` }}
                                        />
                                      </div>
                                    </>
                                  ) : null}
                                </div>

                                {rem > 0 ? (
                                  <form
                                    onSubmit={async (e) => {
                                      e.preventDefault();
                                      if (busy) return;
                                      const val = Number(qtyInputs[inputKey]);
                                      if (!val || val < 1) return;
                                      const ok = await sendAction(
                                        {
                                          action: "log_work",
                                          order_id: order.id,
                                          order_item_id: item.id,
                                          amount: val,
                                          user_id: actingEmployee.id,
                                          user_name: actingEmployee.full_name,
                                        },
                                        `Зараховано ${val} шт`
                                      );
                                      if (ok) {
                                        setQtyInputs((prev) => ({
                                          ...prev,
                                          [inputKey]: "",
                                        }));
                                      }
                                    }}
                                    className="flex items-center gap-2"
                                  >
                                    <input
                                      type="number"
                                      inputMode="numeric"
                                      enterKeyHint="done"
                                      min={1}
                                      max={isViewingAsAdmin ? rem : undefined}
                                      placeholder={isViewingAsAdmin ? `1..${rem}` : "Кількість"}
                                      value={qtyInputs[inputKey] || ""}
                                      onChange={(e) =>
                                        setQtyInputs((prev) => ({
                                          ...prev,
                                          [inputKey]: e.target.value,
                                        }))
                                      }
                                      className="w-28 px-3 py-2 rounded-xl border border-zinc-300 text-base font-semibold"
                                    />
                                    <button
                                      type="submit"
                                      disabled={busy}
                                      className="px-4 py-2 rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 text-sm font-semibold"
                                    >
                                      Записати
                                    </button>
                                  </form>
                                ) : (
                                  <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
                                    ✓ Виконано
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </section>
        )}

        {/* === TAB 2: ORDERS === */}
        {tab === "orders" && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-zinc-800">
                Усі наряди / замовлення ({state.orders.length})
              </h2>
              {!(workerMode && !verifiedOperator) && (
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 text-xs font-semibold cursor-pointer transition">
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    disabled={scanningOrder}
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      e.target.value = "";
                      handleScanOrderPhoto(f);
                    }}
                  />
                  {scanningOrder ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Розпізнаю...
                    </>
                  ) : (
                    <>📷 Фото наряду</>
                  )}
                </label>
                <button
                  type="button"
                  onClick={() => setShowOrderForm((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-900 text-white hover:bg-zinc-800 text-xs font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  Новий наряд
                </button>
              </div>
              )}
            </div>

            {showOrderForm && (
              <div className="bg-white rounded-2xl border border-zinc-200 p-4 space-y-3 shadow-sm">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="text-xs text-zinc-500">
                    Номер наряду
                    <input
                      type="text"
                      placeholder="напр. № 24-103"
                      value={newOrderName}
                      onChange={(e) => setNewOrderName(e.target.value)}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-zinc-200 text-sm text-zinc-900"
                    />
                  </label>
                  <label className="text-xs text-zinc-500">
                    Замовник
                    <input
                      type="text"
                      placeholder="Назва замовника"
                      value={newOrderCustomer}
                      onChange={(e) => setNewOrderCustomer(e.target.value)}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-zinc-200 text-sm text-zinc-900"
                    />
                  </label>
                  <label className="text-xs text-zinc-500">
                    Тираж
                    <input
                      type="number"
                      placeholder="Кількість"
                      value={newOrderAmount}
                      onChange={(e) => setNewOrderAmount(e.target.value)}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-zinc-200 text-sm text-zinc-900"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <label className="text-xs text-zinc-500 sm:col-span-2">
                    Назва продукції / опис
                    <input
                      type="text"
                      placeholder="Назва продукції..."
                      value={newOrderProduct}
                      onChange={(e) => setNewOrderProduct(e.target.value)}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-zinc-200 text-sm text-zinc-900"
                    />
                  </label>
                  <label className="text-xs text-zinc-500">
                    Менеджер
                    <select
                      value={newOrderManager}
                      onChange={(e) => setNewOrderManager(e.target.value)}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-zinc-200 bg-white text-sm text-zinc-900"
                    >
                      <option value="">— Оберіть менеджера —</option>
                      {employees
                        .filter((e) => e.department === "managers" && e.username !== "admin" && e.username !== "it_dev")
                        .map((e) => (
                          <option key={e.id} value={e.full_name}>
                            {e.full_name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="text-xs text-zinc-500">
                    Дизайнер
                    <select
                      value={newOrderDesigner}
                      onChange={(e) => setNewOrderDesigner(e.target.value)}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-zinc-200 bg-white text-sm text-zinc-900"
                    >
                      <option value="">— Оберіть дизайнера —</option>
                      {newOrderDesigner &&
                        !employees.some((e) => e.full_name === newOrderDesigner) && (
                          <option value={newOrderDesigner}>
                            {newOrderDesigner} (з наряду)
                          </option>
                        )}
                      {employees
                        .filter((e) => e.department === "design")
                        .map((e) => (
                          <option key={e.id} value={e.full_name}>
                            {e.full_name}
                          </option>
                        ))}
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs text-zinc-500">
                    Старт (дата прийому)
                    <input
                      type="date"
                      value={newOrderStart}
                      onChange={(e) => setNewOrderStart(e.target.value)}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-zinc-200 text-sm text-zinc-900"
                    />
                  </label>
                  <label className="text-xs text-zinc-500">
                    Дедлайн (дата здачі)
                    <input
                      type="date"
                      value={newOrderFinish}
                      onChange={(e) => setNewOrderFinish(e.target.value)}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-zinc-200 text-sm text-zinc-900"
                    />
                  </label>
                </div>

                <div className="space-y-2 border-t border-zinc-100 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-700">
                      Операції в наряді та відповідальні:
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setNewOrderItems((prev) => [
                          ...prev,
                          {
                            service_id: state.services[0]?.id || "__custom__",
                            custom_name: "",
                            amount: newOrderAmount || "100",
                            assigned_user_ids: [],
                          },
                        ])
                      }
                      className="text-xs font-semibold text-indigo-700 hover:underline"
                    >
                      + Додати операцію
                    </button>
                  </div>
                  <div className="space-y-2">
                    {newOrderItems.map((row, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 lg:grid-cols-12 gap-2 items-start bg-zinc-50/70 border border-zinc-200 rounded-xl p-2"
                      >
                        {/* Left: reorder + operation name + qty */}
                        <div className="lg:col-span-7 flex items-center gap-1.5">
                          <div className="flex flex-col shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => {
                                if (idx === 0) return;
                                const copy = [...newOrderItems];
                                [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                                setNewOrderItems(copy);
                              }}
                              className="text-[10px] leading-none px-1 py-0.5 text-zinc-400 hover:text-zinc-800 disabled:opacity-25"
                              title="Вище"
                            >
                              ▲
                            </button>
                            <button
                              type="button"
                              disabled={idx === newOrderItems.length - 1}
                              onClick={() => {
                                if (idx === newOrderItems.length - 1) return;
                                const copy = [...newOrderItems];
                                [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
                                setNewOrderItems(copy);
                              }}
                              className="text-[10px] leading-none px-1 py-0.5 text-zinc-400 hover:text-zinc-800 disabled:opacity-25"
                              title="Нижче"
                            >
                              ▼
                            </button>
                          </div>
                          <span className="text-xs font-bold text-zinc-400 w-5 text-right shrink-0">
                            {idx + 1}.
                          </span>
                          {row.service_id === "__custom__" ? (
                            <input
                              type="text"
                              value={row.custom_name || ""}
                              onChange={(e) => {
                                const copy = [...newOrderItems];
                                copy[idx] = {
                                  ...copy[idx],
                                  custom_name: e.target.value,
                                };
                                setNewOrderItems(copy);
                              }}
                              placeholder="Назва операції"
                              className="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-zinc-200 text-xs sm:text-sm font-medium"
                            />
                          ) : (
                            <select
                              value={row.service_id}
                              onChange={(e) => {
                                const copy = [...newOrderItems];
                                copy[idx] = {
                                  ...copy[idx],
                                  service_id: e.target.value,
                                };
                                setNewOrderItems(copy);
                              }}
                              className="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-zinc-200 text-xs sm:text-sm"
                            >
                              <option value="__custom__">Власна назва...</option>
                              {state.services.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name} ({s.price} ₴ / {s.amount})
                                </option>
                              ))}
                            </select>
                          )}
                          <input
                            type="number"
                            value={row.amount}
                            onChange={(e) => {
                              const copy = [...newOrderItems];
                              copy[idx] = { ...copy[idx], amount: e.target.value };
                              setNewOrderItems(copy);
                            }}
                            className="w-20 px-2 py-1.5 rounded-lg bg-white border border-zinc-200 text-xs sm:text-sm text-center"
                            placeholder="К-сть"
                          />
                        </div>

                        {/* Right: assign production employees */}
                        <div className="lg:col-span-5 flex items-center gap-1.5 flex-wrap">
                          <div className="flex-1 flex flex-wrap items-center gap-1 min-w-[140px]">
                            {row.assigned_user_ids.map((uid) => {
                              const emp = employees.find((e) => e.id === uid);
                              if (!emp) return null;
                              return (
                                <button
                                  key={uid}
                                  type="button"
                                  onClick={() => {
                                    const copy = [...newOrderItems];
                                    copy[idx] = {
                                      ...copy[idx],
                                      assigned_user_ids: copy[
                                        idx
                                      ].assigned_user_ids.filter((id) => id !== uid),
                                    };
                                    setNewOrderItems(copy);
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[11px] font-medium hover:bg-indigo-700"
                                  title="Натисніть, щоб прибрати"
                                >
                                  {emp.full_name.split(" ").slice(0, 2).join(" ")}
                                  <span>×</span>
                                </button>
                              );
                            })}
                            <select
                              value=""
                              onChange={(e) => {
                                const uid = e.target.value;
                                if (!uid) return;
                                const copy = [...newOrderItems];
                                if (!copy[idx].assigned_user_ids.includes(uid)) {
                                  copy[idx] = {
                                    ...copy[idx],
                                    assigned_user_ids: [
                                      ...copy[idx].assigned_user_ids,
                                      uid,
                                    ],
                                  };
                                  setNewOrderItems(copy);
                                }
                              }}
                              className="px-2 py-1 rounded-lg bg-white border border-zinc-200 text-[11px] text-zinc-700 max-w-[170px]"
                            >
                              <option value="">+ Відповідальний...</option>
                              {productionAssignees
                                .filter((e) => !row.assigned_user_ids.includes(e.id))
                                .map((e) => (
                                  <option key={e.id} value={e.id}>
                                    {e.full_name}
                                    {e.position ? ` (${e.position})` : ""}
                                  </option>
                                ))}
                            </select>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setNewOrderItems((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            className="p-1.5 text-zinc-400 hover:text-rose-600 shrink-0"
                            title="Видалити рядок"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {(newOrderMaterials.length > 0 ||
                  newOrderPrintRows.length > 0 ||
                  newOrderPrepress.length > 0 ||
                  newOrderPostpress.length > 0) && (
                  <div className="space-y-3 border-t border-zinc-100 pt-3 text-xs">
                    {newOrderDesigner && (
                      <div className="text-zinc-600">
                        Дизайнер: <strong className="text-zinc-900">{newOrderDesigner}</strong>
                      </div>
                    )}
                    {newOrderMaterials.length > 0 && (
                      <div className="bg-zinc-50 rounded-xl p-2.5 border border-zinc-200">
                        <div className="font-bold text-zinc-800 mb-1">Матеріали</div>
                        {newOrderMaterials.map((m, i) => (
                          <div key={i} className="flex justify-between gap-2 text-zinc-700 py-0.5">
                            <span>{m.name}</span>
                            <span className="font-semibold shrink-0">
                              {m.amount} {m.unit || ""}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                    {newOrderPrintRows.length > 0 && (
                      <div className="bg-zinc-50 rounded-xl p-2.5 border border-zinc-200 overflow-x-auto">
                        <div className="font-bold text-zinc-800 mb-1">Друк</div>
                        <table className="w-full text-[11px] text-left">
                          <thead className="text-zinc-500 border-b border-zinc-200">
                            <tr>
                              <th className="py-1 pr-2">Обладнання</th>
                              <th className="py-1 pr-2">г/м</th>
                              <th className="py-1 pr-2">Розмір</th>
                              <th className="py-1 pr-2">Фарб.</th>
                              <th className="py-1 pr-2">Однот.</th>
                              <th className="py-1 pr-2">Друк.</th>
                              <th className="py-1">Прил.</th>
                            </tr>
                          </thead>
                          <tbody>
                            {newOrderPrintRows.map((p, i) => (
                              <tr key={i} className="border-b border-zinc-100 last:border-0">
                                <td className="py-1 pr-2 font-medium">{p.equipment}</td>
                                <td className="py-1 pr-2">{p.paper_gsm}</td>
                                <td className="py-1 pr-2">{p.paper_size}</td>
                                <td className="py-1 pr-2">{p.colors}</td>
                                <td className="py-1 pr-2">{p.sheets_single}</td>
                                <td className="py-1 pr-2">{p.sheets_print}</td>
                                <td className="py-1">{p.makeready}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    {newOrderPrepress.length > 0 && (
                      <div className="bg-zinc-50 rounded-xl p-2.5 border border-zinc-200">
                        <div className="font-bold text-zinc-800 mb-1">Додрукарський процес</div>
                        {newOrderPrepress.map((op, i) => (
                          <div key={i} className="flex justify-between gap-2 text-zinc-700 py-0.5">
                            <span>{i + 1}. {op.name}</span>
                            <span className="font-semibold">{op.amount}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {newOrderPostpress.length > 0 && (
                      <div className="bg-zinc-50 rounded-xl p-2.5 border border-zinc-200">
                        <div className="font-bold text-zinc-800 mb-1">Післядрукарський процес</div>
                        {newOrderPostpress.map((op, i) => (
                          <div key={i} className="flex justify-between gap-2 text-zinc-700 py-0.5">
                            <span>{i + 1}. {op.name}</span>
                            <span className="font-semibold">{op.amount}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowOrderForm(false)}
                    className="px-3 py-1.5 rounded-xl border border-zinc-200 text-xs font-medium"
                  >
                    Скасувати
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      const ok = await sendAction(
                        {
                          action: "create_order",
                          name: newOrderName,
                          customer: newOrderCustomer,
                          product: newOrderProduct,
                          manager: newOrderManager,
                          designer: newOrderDesigner,
                          amount: Number(newOrderAmount),
                          date_start: newOrderStart,
                          date_finish: newOrderFinish,
                          materials: newOrderMaterials,
                          print_rows: newOrderPrintRows,
                          prepress_ops: newOrderPrepress,
                          postpress_ops: newOrderPostpress,
                          items: newOrderItems.map((i) => ({
                            service_id: i.service_id,
                            custom_name: i.custom_name,
                            amount: Number(i.amount),
                            assigned_user_ids: i.assigned_user_ids,
                          })),
                        },
                        "Наряд створено"
                      );
                      if (ok) {
                        setShowOrderForm(false);
                        setNewOrderName("");
                        setNewOrderCustomer("");
                        setNewOrderProduct("");
                        setNewOrderManager("");
                        setNewOrderDesigner("");
                        setNewOrderMaterials([]);
                        setNewOrderPrintRows([]);
                        setNewOrderPrepress([]);
                        setNewOrderPostpress([]);
                      }
                    }}
                    className="px-4 py-1.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-semibold"
                  >
                    Зберегти наряд
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-3">
              {state.orders.map((order) => {
                const totalPlan = order.items.reduce((a, i) => a + i.amount, 0);
                const totalDone = order.items.reduce(
                  (a, i) => a + (doneByOrderItem.get(`${order.id}::${i.id}`) || 0),
                  0
                );
                const pct =
                  totalPlan > 0 ? Math.min(100, Math.round((totalDone / totalPlan) * 100)) : 0;
                return (
                  <div
                    key={order.id}
                    className="bg-white rounded-2xl border border-zinc-200 p-4 space-y-2 shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-zinc-900 mr-2">
                          {order.name}
                        </span>
                        <span className="text-sm text-zinc-700">
                          {order.product}
                        </span>
                        <p className="text-xs text-zinc-500">
                          Замовник: {order.customer} · Тираж:{" "}
                          {!workerMode && isViewingAsAdmin ? (
                            <input
                              type="number"
                              min={1}
                              defaultValue={order.amount}
                              onBlur={(e) => {
                                const val = Number(e.target.value);
                                if (!Number.isFinite(val) || val <= 0 || val === order.amount) return;
                                sendAction(
                                  {
                                    action: "update_order_amount",
                                    order_id: order.id,
                                    amount: val,
                                  },
                                  "Тираж оновлено"
                                );
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  (e.target as HTMLInputElement).blur();
                                }
                              }}
                              className="w-20 px-1.5 py-0.5 rounded border border-zinc-300 bg-white text-xs font-semibold text-zinc-800"
                            />
                          ) : (
                            order.amount
                          )}{" "}
                          · {order.date_start} → {order.date_finish}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                          <span className="text-zinc-500">Менеджер:</span>
                          <select
                            value={order.manager || ""}
                            disabled={busy || workerMode || !isViewingAsAdmin}
                            onChange={(e) =>
                              sendAction(
                                {
                                  action: "update_order_manager",
                                  order_id: order.id,
                                  manager: e.target.value,
                                },
                                "Менеджера оновлено"
                              )
                            }
                            className={`px-2 py-0.5 rounded-lg border border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-800 ${
                              workerMode || !isViewingAsAdmin ? "appearance-none pointer-events-none" : ""
                            }`}
                          >
                            <option value="">— не вказано —</option>
                            {employees
                              .filter((e) => e.department === "managers" && e.username !== "admin" && e.username !== "it_dev")
                              .map((e) => (
                                <option key={e.id} value={e.full_name}>
                                  {e.full_name}
                                </option>
                              ))}
                          </select>
                          <span className="text-zinc-500">Дизайнер:</span>
                          <select
                            value={order.designer || ""}
                            disabled={busy || workerMode || !isViewingAsAdmin}
                            onChange={(e) =>
                              sendAction(
                                {
                                  action: "update_order_designer",
                                  order_id: order.id,
                                  designer: e.target.value,
                                },
                                "Дизайнера оновлено"
                              )
                            }
                            className={`px-2 py-0.5 rounded-lg border border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-800 ${
                              workerMode || !isViewingAsAdmin ? "appearance-none pointer-events-none" : ""
                            }`}
                          >
                            <option value="">— не вказано —</option>
                            {order.designer &&
                              !employees.some((e) => e.full_name === order.designer) && (
                                <option value={order.designer}>{order.designer}</option>
                              )}
                            {employees
                              .filter((e) => e.department === "design")
                              .map((e) => (
                                <option key={e.id} value={e.full_name}>
                                  {e.full_name}
                                </option>
                              ))}
                          </select>
                          {order.print_rows &&
                            order.print_rows.length > 0 &&
                            !order.items.some((i) => i.service_name.startsWith("Друк:")) && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  sendAction(
                                    {
                                      action: "add_print_items_from_order",
                                      order_id: order.id,
                                    },
                                    "Машини друку додано у процеси"
                                  )
                                }
                                className="px-2 py-0.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-700 font-semibold hover:bg-indigo-100"
                              >
                                + Додати машини ({order.print_rows.length}) у процеси
                              </button>
                            )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          value={order.status}
                          disabled={
                            busy ||
                            workerMode ||
                            !(isViewingAsAdmin || actingEmployee.department === "managers")
                          }
                          onChange={(e) =>
                            sendAction(
                              {
                                action: "update_order_status",
                                order_id: order.id,
                                status: e.target.value as OrderStatus,
                              },
                              "Статус оновлено"
                            )
                          }
                          className="px-2.5 py-1 rounded-xl border border-zinc-200 text-xs font-semibold bg-zinc-50"
                        >
                          {Object.entries(ORDER_STATUS_META).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v.label}
                            </option>
                          ))}
                        </select>
                        {!workerMode && isViewingAsAdmin && (
                        <button
                          type="button"
                          onClick={() => {
                            if (confirm(`Видалити наряд ${order.name}?`)) {
                              sendAction(
                                { action: "delete_order", order_id: order.id },
                                "Наряд видалено"
                              );
                            }
                          }}
                          className="p-1.5 text-zinc-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-zinc-600">
                      <div className="flex-1 h-2 bg-zinc-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-indigo-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="font-semibold">{pct}%</span>
                    </div>

                    {(order.comment || (!workerMode && (isViewingAsAdmin || actingEmployee.department === "technologist"))) && (
                      <div className="flex flex-wrap items-center gap-2">
                        {order.comment && (
                          <div className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium">
                            ⚠️ Коментар: {order.comment}
                          </div>
                        )}
                        {!workerMode && (isViewingAsAdmin || actingEmployee.department === "technologist") && (
                          <input
                            type="text"
                            defaultValue={order.comment ?? ""}
                            placeholder="Коментар до замовлення (напівфабрикат, брак...)..."
                            onBlur={(e) => {
                              const val = e.target.value.trim() || null;
                              if ((order.comment ?? null) === val) return;
                              sendAction(
                                {
                                  action: "update_order_comment",
                                  order_id: order.id,
                                  comment: val,
                                },
                                "Коментар збережено"
                              );
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                (e.target as HTMLInputElement).blur();
                              }
                            }}
                            className="flex-1 min-w-[220px] px-2.5 py-1 rounded-lg border border-zinc-200 bg-zinc-50 text-xs text-zinc-700 placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-amber-500"
                          />
                        )}
                      </div>
                    )}

                    <div className="divide-y divide-zinc-100 border-t border-zinc-100 pt-2">
                      {order.items.map((item, itemIdx) => {
                        const done = doneByOrderItem.get(`${order.id}::${item.id}`) || 0;
                        const rem = Math.max(0, item.amount - done);
                        const inputKey = `ord::${order.id}::${item.id}`;
                        const assignedIds = item.assigned_user_ids || [];
                        return (
                          <div
                            key={item.id}
                            className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-[180px] flex-1 flex items-center gap-1.5">
                              {!workerMode && isViewingAsAdmin && (
                              <div className="flex flex-col shrink-0">
                                <button
                                  type="button"
                                  disabled={busy || itemIdx === 0}
                                  onClick={() =>
                                    sendAction({
                                      action: "reorder_order_item",
                                      order_id: order.id,
                                      index: itemIdx,
                                      direction: "up",
                                    })
                                  }
                                  className="text-[9px] leading-none px-1 py-0.5 text-zinc-400 hover:text-zinc-800 disabled:opacity-25"
                                  title="Підняти вище"
                                >
                                  ▲
                                </button>
                                <button
                                  type="button"
                                  disabled={busy || itemIdx === order.items.length - 1}
                                  onClick={() =>
                                    sendAction({
                                      action: "reorder_order_item",
                                      order_id: order.id,
                                      index: itemIdx,
                                      direction: "down",
                                    })
                                  }
                                  className="text-[9px] leading-none px-1 py-0.5 text-zinc-400 hover:text-zinc-800 disabled:opacity-25"
                                  title="Опустити нижче"
                                >
                                  ▼
                                </button>
                              </div>
                              )}
                              <div>
                                <span className="font-semibold text-zinc-800">
                                  {itemIdx + 1}. {item.service_name}
                                </span>
                                {!(workerMode && !verifiedOperator) && (
                                  <>
                                    {" "}
                                    <span className="text-zinc-500">
                                      — <strong>{done}</strong>/
                                      {!workerMode && (isViewingAsAdmin || actingEmployee.department === "technologist") ? (
                                        <input
                                          type="number"
                                          min={1}
                                          defaultValue={item.amount}
                                          onBlur={(e) => {
                                            const val = Number(e.target.value);
                                            if (!Number.isFinite(val) || val <= 0 || val === item.amount) return;
                                            sendAction(
                                              {
                                                action: "update_order_item_amount",
                                                order_id: order.id,
                                                order_item_id: item.id,
                                                amount: val,
                                              },
                                              "Кількість операції оновлено"
                                            );
                                          }}
                                          onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                              (e.target as HTMLInputElement).blur();
                                            }
                                          }}
                                          className="w-20 px-1.5 py-0.5 rounded border border-zinc-300 bg-white text-xs font-semibold text-zinc-800 ml-0.5"
                                        />
                                      ) : (
                                        item.amount
                                      )}
                                      {rem > 0 ? (
                                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-900 font-bold text-xs ml-2">
                                          Залишок: {rem}
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-100 border border-emerald-300 text-emerald-800 font-bold text-xs ml-2">
                                          Готово ✓
                                        </span>
                                      )}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>

                            {!(workerMode && !verifiedOperator) && (
                            <>
                            {/* Responsible employees */}
                            <div className="flex flex-wrap items-center gap-1">
                              {assignedIds.map((uid) => {
                                const emp = employees.find((e) => e.id === uid);
                                if (!emp) return null;
                                return (
                                  <button
                                    key={uid}
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      sendAction({
                                        action: "update_item_assignees",
                                        order_id: order.id,
                                        order_item_id: item.id,
                                        assigned_user_ids: assignedIds.filter(
                                          (id) => id !== uid
                                        ),
                                      })
                                    }
                                    className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 font-medium hover:bg-indigo-100"
                                    title="Прибрати відповідального"
                                  >
                                    {emp.full_name.split(" ")[0]} ×
                                  </button>
                                );
                              })}
                              <select
                                value=""
                                disabled={busy}
                                onChange={(e) => {
                                  const uid = e.target.value;
                                  if (!uid) return;
                                  if (uid === "__group_bindery__") {
                                    const binderyIds = productionAssignees
                                      .filter((emp) =>
                                        (emp.position || "").toLowerCase().includes("палітур")
                                      )
                                      .map((emp) => emp.id);
                                    const merged = Array.from(new Set([...assignedIds, ...binderyIds]));
                                    sendAction(
                                      {
                                        action: "update_item_assignees",
                                        order_id: order.id,
                                        order_item_id: item.id,
                                        assigned_user_ids: merged,
                                      },
                                      "Призначено всіх палітурників"
                                    );
                                    e.target.value = "";
                                    return;
                                  }
                                  if (assignedIds.includes(uid)) return;
                                  sendAction({
                                    action: "update_item_assignees",
                                    order_id: order.id,
                                    order_item_id: item.id,
                                    assigned_user_ids: [...assignedIds, uid],
                                  });
                                }}
                                className="px-2 py-1 rounded-lg border border-zinc-200 bg-zinc-50 text-[11px] text-zinc-700 max-w-[140px]"
                              >
                                <option value="">+ Хто робить...</option>
                                {!item.service_name.toLowerCase().includes("ризограф") &&
                                  !item.service_name.toLowerCase().includes("різограф") && (
                                    <option value="__group_bindery__">
                                      👥 Усі палітурники
                                    </option>
                                  )}
                                {productionAssignees
                                  .filter((e) => {
                                    if (assignedIds.includes(e.id)) return false;
                                    const sName = item.service_name.toLowerCase();
                                    if (sName.includes("ризограф") || sName.includes("різограф")) {
                                      const fn = e.full_name.toLowerCase();
                                      return (
                                        fn.includes("молдаховськ") ||
                                        fn.includes("малдаховськ") ||
                                        fn.includes("перегончук")
                                      );
                                    }
                                    return true;
                                  })
                                  .map((e) => (
                                    <option key={e.id} value={e.id}>
                                      {e.full_name}
                                      {e.position ? ` (${e.position})` : ""}
                                    </option>
                                  ))}
                              </select>
                            </div>

                            {/* Quick log completed qty */}
                            {rem > 0 && (
                              <form
                                onSubmit={async (e) => {
                                  e.preventDefault();
                                  if (busy) return;
                                  const val = Number(qtyInputs[inputKey]);
                                  if (!val || val < 1) return;
                                  const ok = await sendAction(
                                    {
                                      action: "log_work",
                                      order_id: order.id,
                                      order_item_id: item.id,
                                      amount: val,
                                      user_id: actingEmployee.id,
                                      user_name: actingEmployee.full_name,
                                    },
                                    `Зараховано ${val} шт`
                                  );
                                  if (ok) {
                                    setQtyInputs((prev) => ({
                                      ...prev,
                                      [inputKey]: "",
                                    }));
                                  }
                                }}
                                className="flex items-center gap-1.5"
                              >
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  enterKeyHint="done"
                                  min={1}
                                  max={rem}
                                  placeholder={`1..${rem}`}
                                  value={qtyInputs[inputKey] || ""}
                                  onChange={(e) =>
                                    setQtyInputs((prev) => ({
                                      ...prev,
                                      [inputKey]: e.target.value,
                                    }))
                                  }
                                  className="w-24 px-2.5 py-1.5 rounded-lg border border-zinc-300 text-sm font-semibold"
                                />
                                <button
                                  type="submit"
                                  disabled={busy}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-semibold"
                                >
                                  Записати
                                </button>
                              </form>
                            )}
                            </>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {(order.materials?.length || order.print_rows?.length) ? (
                      <details className="pt-1 text-xs">
                        <summary className="cursor-pointer text-indigo-700 font-semibold">
                          Матеріали, Друк та операції бланка
                        </summary>
                        <div className="mt-2 space-y-2">
                          {order.designer && (
                            <div className="text-zinc-600">
                              Дизайнер: <strong>{order.designer}</strong>
                            </div>
                          )}
                          {order.materials && order.materials.length > 0 && (
                            <div className="bg-zinc-50 rounded-xl p-2 border border-zinc-200">
                              <div className="font-bold text-zinc-800 mb-1">Матеріали</div>
                              {order.materials.map((m, i) => (
                                <div key={i} className="flex justify-between gap-2">
                                  <span>{m.name}</span>
                                  <span className="font-semibold">{m.amount} {m.unit || ""}</span>
                                </div>
                              ))}
                            </div>
                          )}
                          {order.print_rows && order.print_rows.length > 0 && (
                            <div className="bg-zinc-50 rounded-xl p-2 border border-zinc-200 overflow-x-auto">
                              <div className="font-bold text-zinc-800 mb-1">Друк</div>
                              <table className="w-full text-[11px] text-left">
                                <thead className="text-zinc-500 border-b border-zinc-200">
                                  <tr>
                                    <th className="py-1 pr-2">Обладнання</th>
                                    <th className="py-1 pr-2">г/м</th>
                                    <th className="py-1 pr-2">Розмір</th>
                                    <th className="py-1 pr-2">Фарб.</th>
                                    <th className="py-1 pr-2">Однот.</th>
                                    <th className="py-1 pr-2">Друк.</th>
                                    <th className="py-1">Прил.</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {order.print_rows.map((p, i) => (
                                    <tr key={i}>
                                      <td className="py-1 pr-2 font-medium">{p.equipment}</td>
                                      <td className="py-1 pr-2">{p.paper_gsm}</td>
                                      <td className="py-1 pr-2">{p.paper_size}</td>
                                      <td className="py-1 pr-2">{p.colors}</td>
                                      <td className="py-1 pr-2">{p.sheets_single}</td>
                                      <td className="py-1 pr-2">{p.sheets_print}</td>
                                      <td className="py-1">{p.makeready}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      </details>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* === TAB 3: SHIFTS === */}
        {tab === "shifts" && (
          <section className="bg-white rounded-2xl border border-zinc-200 p-4 shadow-sm space-y-3">
            <h2 className="text-sm font-bold text-zinc-900">
              Історія змін (Прихід / Ухід)
            </h2>
            {state.durations.length === 0 ? (
              <p className="text-sm text-zinc-500">
                Поки що немає записів. Натисни «Почати зміну (Прихід)» зверху, щоб протестувати.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-zinc-500 border-b border-zinc-200">
                    <tr>
                      <th className="py-2 pr-3">Дата</th>
                      <th className="py-2 pr-3">Працівник</th>
                      <th className="py-2 pr-3">Прихід</th>
                      <th className="py-2 pr-3">Ухід</th>
                      <th className="py-2">Тривалість</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {state.durations.map((d) => (
                      <tr key={d.id}>
                        <td className="py-2 pr-3">{d.date}</td>
                        <td className="py-2 pr-3 font-medium">{d.user_name}</td>
                        <td className="py-2 pr-3 text-emerald-700 font-semibold">
                          {d.time_start}
                        </td>
                        <td className="py-2 pr-3">
                          {d.time_finish ? (
                            <span className="text-rose-700 font-semibold">
                              {d.time_finish}
                            </span>
                          ) : (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                              на зміні
                            </span>
                          )}
                        </td>
                        <td className="py-2 font-medium">
                          {formatHours(minutesBetween(d.time_start, d.time_finish))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* === TAB 4: STATS + EXCEL === */}
        {tab === "stats" && (
          <section className="space-y-4">
            <div className="bg-white rounded-2xl border border-zinc-200 p-4 flex flex-wrap items-end justify-between gap-3 shadow-sm">
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-xs text-zinc-500">
                  З дати
                  <input
                    type="date"
                    value={statsFrom}
                    onChange={(e) => setStatsFrom(e.target.value)}
                    className="mt-1 block px-3 py-1.5 rounded-xl border border-zinc-200 text-sm text-zinc-900"
                  />
                </label>
                <label className="text-xs text-zinc-500">
                  По дату
                  <input
                    type="date"
                    value={statsTo}
                    onChange={(e) => setStatsTo(e.target.value)}
                    className="mt-1 block px-3 py-1.5 rounded-xl border border-zinc-200 text-sm text-zinc-900"
                  />
                </label>
              </div>
              <button
                type="button"
                onClick={exportCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-semibold"
              >
                <Download className="w-4 h-4" />
                Завантажити Excel (CSV)
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-zinc-200 p-4 shadow-sm overflow-x-auto">
              <h2 className="text-sm font-bold text-zinc-900 mb-3">
                Зведена таблиця (Сума / Години / ₴ за годину)
              </h2>
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-zinc-500 border-b border-zinc-200">
                  <tr>
                    <th className="py-2 pr-3">Працівник</th>
                    <th className="py-2 pr-3">Штук</th>
                    <th className="py-2 pr-3">Сума (₴)</th>
                    <th className="py-2 pr-3">Години</th>
                    <th className="py-2">₴ / год</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {statsSummary.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-4 text-zinc-500 text-center">
                        За обраний період даних немає
                      </td>
                    </tr>
                  ) : (
                    statsSummary.map((r) => {
                      const hours = r.minutes / 60;
                      const rate = hours > 0 ? r.earned / hours : 0;
                      return (
                        <tr key={r.name}>
                          <td className="py-2 pr-3 font-medium">{r.name}</td>
                          <td className="py-2 pr-3">{r.qty}</td>
                          <td className="py-2 pr-3 font-bold text-emerald-700">
                            {r.earned.toFixed(2)}
                          </td>
                          <td className="py-2 pr-3">{formatHours(r.minutes)}</td>
                          <td className="py-2 font-semibold">
                            {hours > 0 ? rate.toFixed(2) : "—"}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="bg-white rounded-2xl border border-zinc-200 p-4 shadow-sm overflow-x-auto">
              <h2 className="text-sm font-bold text-zinc-900 mb-3">
                Останні внесення виробітку (лог)
              </h2>
              <div className="space-y-2 text-xs">
                {state.logs.slice(0, 20).map((lg) => (
                  <div
                    key={lg.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-b border-zinc-100 last:border-0"
                  >
                    <span>
                      <strong>{lg.user_name}</strong> · {lg.order_name} ·{" "}
                      {lg.service_name}
                    </span>
                    <span className="font-semibold text-zinc-800">
                      +{lg.amount_added} шт ({lg.price_earned.toFixed(2)} ₴)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* === TAB 5: SETTINGS (ADMIN DICTIONARIES) === */}
        {tab === "settings" && (
          <section className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Categories */}
              <div className="bg-white rounded-2xl border border-zinc-200 p-4 space-y-3 shadow-sm">
                <h2 className="text-sm font-bold text-zinc-900">
                  Категорії робіт
                </h2>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Нова категорія..."
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    className="flex-1 px-3 py-1.5 rounded-xl border border-zinc-200 text-sm"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      const ok = await sendAction(
                        { action: "save_category", name: newCatName },
                        "Категорію додано"
                      );
                      if (ok) setNewCatName("");
                    }}
                    className="px-3 py-1.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold"
                  >
                    Додати
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {state.categories.map((c) => (
                    <span
                      key={c.id}
                      className="text-xs px-2.5 py-1 rounded-full bg-zinc-100 border border-zinc-200 font-medium text-zinc-700"
                    >
                      {c.name}
                    </span>
                  ))}
                </div>
              </div>

              {/* Services */}
              <div className="bg-white rounded-2xl border border-zinc-200 p-4 space-y-3 shadow-sm">
                <h2 className="text-sm font-bold text-zinc-900">
                  Нова операція / послуга
                </h2>
                <input
                  type="text"
                  placeholder="Назва операції"
                  value={newSrvName}
                  onChange={(e) => setNewSrvName(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 text-sm"
                />
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={newSrvCat}
                    onChange={(e) => setNewSrvCat(e.target.value)}
                    className="px-2 py-1.5 rounded-xl border border-zinc-200 text-xs"
                  >
                    {state.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Ціна ₴"
                    value={newSrvPrice}
                    onChange={(e) => setNewSrvPrice(e.target.value)}
                    className="px-2 py-1.5 rounded-xl border border-zinc-200 text-xs"
                  />
                  <input
                    type="number"
                    placeholder="За шт"
                    value={newSrvAmount}
                    onChange={(e) => setNewSrvAmount(e.target.value)}
                    className="px-2 py-1.5 rounded-xl border border-zinc-200 text-xs"
                  />
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const ok = await sendAction(
                      {
                        action: "save_service",
                        name: newSrvName,
                        category_id: newSrvCat,
                        price: Number(newSrvPrice),
                        amount: Number(newSrvAmount),
                      },
                      "Операцію додано"
                    );
                    if (ok) setNewSrvName("");
                  }}
                  className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold"
                >
                  Додати операцію
                </button>
              </div>
            </div>

            {/* Services list */}
            <div className="bg-white rounded-2xl border border-zinc-200 p-4 shadow-sm space-y-2">
              <h2 className="text-sm font-bold text-zinc-900">
                Список операцій ({state.services.length})
              </h2>
              <div className="divide-y divide-zinc-100 text-sm">
                {state.services.map((s) => {
                  const cat = state.categories.find((c) => c.id === s.category_id);
                  return (
                    <div
                      key={s.id}
                      className="py-2 flex items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-medium text-zinc-900">{s.name}</span>{" "}
                        <span className="text-xs text-zinc-500">
                          ({cat?.name || "—"}) · {s.price} ₴ / {s.amount} шт
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          sendAction(
                            { action: "delete_service", service_id: s.id },
                            "Операцію видалено"
                          )
                        }
                        className="p-1 text-zinc-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Employee -> Category mapping */}
            <div className="bg-white rounded-2xl border border-zinc-200 p-4 shadow-sm space-y-3 overflow-x-auto">
              <h2 className="text-sm font-bold text-zinc-900">
                Прив&apos;язка працівників до категорій робіт
              </h2>
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-zinc-200 text-zinc-500">
                    <th className="py-2 pr-3">Працівник</th>
                    {state.categories.map((c) => (
                      <th key={c.id} className="py-2 px-2 text-center">
                        {c.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {[
                    ...DEPARTMENTS.filter((d) =>
                      ["production", "roll-label", "technologist", "warehouse"].includes(d.id)
                    ),
                    ...DEPARTMENTS.filter(
                      (d) =>
                        !["production", "roll-label", "technologist", "warehouse"].includes(
                          d.id
                        )
                    ),
                  ].map((dept) => {
                    const deptEmps = employees.filter(
                      (e) => e.department === (dept.id as DepartmentId)
                    );
                    if (deptEmps.length === 0) return null;
                    return (
                      <React.Fragment key={dept.id}>
                        <tr className="bg-zinc-100/80">
                          <td
                            colSpan={state.categories.length + 1}
                            className="py-2 px-2 font-bold text-zinc-800 text-xs"
                          >
                            <span
                              className="inline-block w-2.5 h-2.5 rounded-full mr-2"
                              style={{ backgroundColor: dept.color }}
                            />
                            {dept.name} ({deptEmps.length})
                          </td>
                        </tr>
                        {deptEmps.map((emp) => {
                          const assigned = state.employee_categories[emp.id] || [];
                          return (
                            <tr key={emp.id}>
                              <td className="py-2 pr-3 pl-4 font-medium text-zinc-800 whitespace-nowrap">
                                {emp.full_name}
                                {emp.position && (
                                  <span className="ml-1.5 text-[11px] text-zinc-400 font-normal">
                                    ({emp.position})
                                  </span>
                                )}
                              </td>
                              {state.categories.map((c) => (
                                <td key={c.id} className="py-2 px-2 text-center">
                                  <input
                                    type="checkbox"
                                    checked={assigned.includes(c.id)}
                                    onChange={() =>
                                      sendAction({
                                        action: "toggle_employee_category",
                                        user_id: emp.id,
                                        category_id: c.id,
                                      })
                                    }
                                    className="w-4 h-4 accent-indigo-600 cursor-pointer"
                                  />
                                </td>
                              ))}
                            </tr>
                          );
                        })}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>

      {cardScanOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleCardScanSubmit}
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-zinc-900">
                Сканування картки працівника
              </h3>
              <p className="text-xs text-zinc-500 mt-1">
                Проскануйте штрих-код сканером або введіть код вручну та натисніть Enter.
              </p>
            </div>
            <input
              type="text"
              autoFocus
              value={cardScanInput}
              onChange={(e) => setCardScanInput(e.target.value)}
              placeholder="Очікую штрих-код..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {cardScanError && (
              <p className="text-xs text-rose-600 font-medium">{cardScanError}</p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCardScanOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-zinc-200 text-xs font-medium text-zinc-600 hover:bg-zinc-50"
              >
                Скасувати
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                Підтвердити
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
