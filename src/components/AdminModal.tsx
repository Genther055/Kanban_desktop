"use client";

import React, { useMemo, useState } from "react";
import {
  X,
  UserPlus,
  Users,
  Upload,
  Pencil,
  Trash2,
  Check,
  Shield,
  Dices,
  Copy,
  Sparkles,
  QrCode,
} from "lucide-react";
import {
  DEPARTMENT_MAP,
  DEPARTMENTS,
  DepartmentId,
  parseExtraDepartments,
  SafeUser,
  userHasDepartment,
  UserRole,
} from "@/lib/types";

interface AdminModalProps {
  currentUser: SafeUser;
  users: SafeUser[];
  onClose: () => void;
  onUsersChanged: () => void;
}

type Tab = "list" | "add" | "bulk";

function randomPin3(): string {
  return String(Math.floor(100 + Math.random() * 900));
}

export function AdminModal({
  currentUser,
  users,
  onClose,
  onUsersChanged,
}: AdminModalProps) {
  const [tab, setTab] = useState<Tab>("list");
  const [deptFilter, setDeptFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [editingUser, setEditingUser] = useState<SafeUser | null>(null);

  // Add / Edit single user form
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState(randomPin3());
  const [department, setDepartment] = useState<DepartmentId>("production");
  const [extraDepts, setExtraDepts] = useState<DepartmentId[]>([]);
  const [role, setRole] = useState<UserRole>("employee");
  const [telegramChatId, setTelegramChatId] = useState("");
  const [saving, setSaving] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [message, setMessage] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Bulk import textarea
  const [bulkText, setBulkText] = useState("");

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (
        deptFilter !== "all" &&
        !userHasDepartment(u, deptFilter as DepartmentId)
      ) {
        return false;
      }
      if (
        q &&
        !u.full_name.toLowerCase().includes(q) &&
        !u.username.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [users, deptFilter, search]);

  function startEdit(u: SafeUser) {
    setEditingUser(u);
    setFullName(u.full_name);
    setPassword(u.pin_code || "");
    setDepartment(u.department);
    setExtraDepts(parseExtraDepartments(u.secondary_department, u.department));
    setRole(u.role);
    setTelegramChatId(u.telegram_chat_id || "");
    setMessage(null);
    setTab("add");
  }

  function resetForm() {
    setEditingUser(null);
    setFullName("");
    setPassword(randomPin3());
    setDepartment("production");
    setExtraDepts([]);
    setRole("employee");
    setTelegramChatId("");
  }

  function toggleExtraDept(deptId: DepartmentId) {
    if (deptId === department) return;
    setExtraDepts((prev) =>
      prev.includes(deptId)
        ? prev.filter((d) => d !== deptId)
        : [...prev, deptId]
    );
  }

  function selectAllExceptAccounting() {
    const list = DEPARTMENTS.map((d) => d.id).filter(
      (id) => id !== department && id !== "accounting"
    );
    setExtraDepts(list);
  }

  function selectAllOtherDepts() {
    const list = DEPARTMENTS.map((d) => d.id).filter((id) => id !== department);
    setExtraDepts(list);
  }

  async function handleCopyPinList() {
    const lines = users
      .filter((u) => u.is_active)
      .map((u) => {
        const dept = DEPARTMENT_MAP[u.department]?.name ?? u.department;
        return `${u.full_name} (${dept}) — код: ${u.pin_code || "не заданий"}`;
      });
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setMessage({
        type: "ok",
        text: `Скопійовано список з ${lines.length} працівників та їх 3-значних кодів!`,
      });
    } catch {
      setMessage({
        type: "err",
        text: "Не вдалося скопіювати в буфер обміну",
      });
    }
  }

  async function handleSaveSingle(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      if (editingUser) {
        const res = await fetch(`/api/users/${editingUser.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            full_name: fullName,
            department,
            secondary_department:
              extraDepts.filter((d) => d !== department).join(",") || null,
            role,
            telegram_chat_id: telegramChatId,
            ...(password.trim() ? { password: password.trim() } : {}),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setMessage({ type: "err", text: data.error || "Помилка оновлення" });
        } else {
          setMessage({ type: "ok", text: "Дані працівника оновлено" });
          resetForm();
          onUsersChanged();
          setTab("list");
        }
      } else {
        const res = await fetch("/api/users", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            full_name: fullName,
            password,
            department,
            secondary_department:
              extraDepts.filter((d) => d !== department).join(",") || null,
            role,
            telegram_chat_id: telegramChatId || null,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setMessage({ type: "err", text: data.error || "Помилка створення" });
        } else {
          setMessage({
            type: "ok",
            text: `Додано: ${data.user.full_name} — код: ${password}`,
          });
          resetForm();
          onUsersChanged();
        }
      }
    } catch {
      setMessage({ type: "err", text: "Помилка з'єднання" });
    } finally {
      setSaving(false);
    }
  }

  async function handleBulkImport(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);

    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const deptAliasMap: Record<string, DepartmentId> = {
      design: "design",
      дизайн: "design",
      managers: "managers",
      менеджери: "managers",
      мененджери: "managers",
      менеджер: "managers",
      logistics: "logistics",
      логістика: "logistics",
      technologist: "technologist",
      технолог: "technologist",
      технологи: "technologist",
      production: "production",
      виробництво: "production",
      "roll-label": "roll-label",
      "рулонна етикетка": "roll-label",
      рулонка: "roll-label",
      accounting: "accounting",
      бухгалтерія: "accounting",
      warehouse: "warehouse",
      склад: "warehouse",
    };

    const items = lines.map((line) => {
      const parts = line.split(/[;,]/).map((p) => p.trim());
      const [fName, rawDept, rawPin] = parts;
      const dept = deptAliasMap[(rawDept || "").toLowerCase()] || "production";
      return {
        full_name: fName || "",
        password: rawPin || randomPin3(),
        department: dept,
        role: "employee",
      };
    });

    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Помилка імпорту" });
      } else {
        const errInfo =
          data.errors?.length > 0 ? ` Помилки: ${data.errors.join("; ")}` : "";
        setMessage({
          type: "ok",
          text: `Додано працівників: ${data.created?.length ?? 0}.${errInfo}`,
        });
        setBulkText("");
        onUsersChanged();
      }
    } catch {
      setMessage({ type: "err", text: "Помилка з'єднання" });
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(u: SafeUser) {
    await fetch(`/api/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !u.is_active }),
    });
    onUsersChanged();
  }

  async function handleSyncStaff() {
    setDemoLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/sync-staff", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setMessage({
          type: "ok",
          text:
            data.addedCount > 0
              ? `Додано нових працівників: ${data.addedCount} (Склад + Валерія Воронюк)!`
              : "Усі працівники вже є в системі!",
        });
        onUsersChanged();
      } else {
        setMessage({ type: "err", text: data.error || "Помилка оновлення" });
      }
    } finally {
      setDemoLoading(false);
    }
  }

  async function handleSeedDemo() {
    setDemoLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/seed-demo", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setMessage({
          type: "ok",
          text: `Додано ${data.createdCount} тестових задач по всіх 7 відділах + запис у журнал активності!`,
        });
        onUsersChanged();
      } else {
        setMessage({ type: "err", text: data.error || "Помилка" });
      }
    } finally {
      setDemoLoading(false);
    }
  }

  async function handleClearAllTasks() {
    if (
      !confirm(
        "Очистити ВСІ задачі з усіх відділів? (Список працівників та їхні коди залишаться без змін.)"
      )
    ) {
      return;
    }
    setDemoLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/seed-demo", { method: "DELETE" });
      const data = await res.json();
      if (res.ok) {
        setMessage({
          type: "ok",
          text: `Очищено задач: ${data.deletedCount}. Дошки готові до запуску!`,
        });
        onUsersChanged();
      } else {
        setMessage({ type: "err", text: data.error || "Помилка" });
      }
    } finally {
      setDemoLoading(false);
    }
  }

  async function handleDelete(u: SafeUser) {
    if (!confirm(`Видалити акаунт ${u.full_name}?`)) return;
    await fetch(`/api/users/${u.id}`, { method: "DELETE" });
    onUsersChanged();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/30 backdrop-blur-md p-0 sm:p-4">
      <div className="w-full sm:max-w-2xl glass-modal rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-blue-600" />
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              Працівники та коди ({users.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 gap-1 bg-slate-50">
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => {
                setTab("list");
                setMessage(null);
              }}
              className={`px-3 py-2.5 text-sm font-medium border-b-2 flex items-center gap-1.5 transition ${
                tab === "list"
                  ? "border-blue-600 text-blue-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Users className="w-4 h-4" />
              Список
            </button>
            <button
              type="button"
              onClick={() => {
                if (tab !== "add") resetForm();
                setTab("add");
                setMessage(null);
              }}
              className={`px-3 py-2.5 text-sm font-medium border-b-2 flex items-center gap-1.5 transition ${
                tab === "add"
                  ? "border-blue-600 text-blue-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <UserPlus className="w-4 h-4" />
              {editingUser ? "Редагувати" : "Додати"}
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("bulk");
                setMessage(null);
              }}
              className={`px-3 py-2.5 text-sm font-medium border-b-2 flex items-center gap-1.5 transition ${
                tab === "bulk"
                  ? "border-blue-600 text-blue-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Upload className="w-4 h-4" />
              Списком
            </button>
          </div>

          {tab === "list" && (
            <div className="flex items-center gap-1.5">
              <a
                href="/install"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-900 text-white text-xs font-medium hover:bg-zinc-800"
                title="Відкрити QR-код для встановлення додатку на пристрої"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>QR додатка</span>
              </a>
              <button
                type="button"
                onClick={handleCopyPinList}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100"
                title="Скопіювати список ПІБ і кодів"
              >
                <Copy className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Копіювати коди</span>
              </button>
            </div>
          )}
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {message && (
            <div
              className={`p-3 rounded-xl text-sm border ${
                message.type === "ok"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-rose-50 border-rose-200 text-rose-700"
              }`}
            >
              {message.text}
            </div>
          )}

          {tab === "list" && (
            <div className="space-y-3">
              {/* Demo & Staff Sync helper bar */}
              <div className="p-3 rounded-2xl bg-slate-50/90 border border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-600">
                  Швидкі дії:
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={demoLoading}
                    onClick={handleSyncStaff}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition disabled:opacity-50"
                  >
                    Додати Склад + Валерію
                  </button>
                  <button
                    type="button"
                    disabled={demoLoading}
                    onClick={handleSeedDemo}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium transition disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Тестові задачі
                  </button>
                  <button
                    type="button"
                    disabled={demoLoading}
                    onClick={handleClearAllTasks}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-medium transition disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Очистити
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Пошук за прізвищем або ім'ям..."
                  className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="all">Усі відділи</option>
                  {DEPARTMENTS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {filteredUsers.map((u) => {
                  const dept = DEPARTMENT_MAP[u.department];
                  const userExtraIds = parseExtraDepartments(
                    u.secondary_department,
                    u.department
                  );
                  const isAllExceptAcc =
                    u.department !== "accounting" &&
                    !userExtraIds.includes("accounting") &&
                    userExtraIds.length === DEPARTMENTS.length - 2;
                  return (
                    <div
                      key={u.id}
                      className={`p-3 flex items-center justify-between gap-2 ${
                        u.is_active ? "bg-white" : "bg-slate-50 opacity-60"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-sm text-slate-900 truncate">
                            {u.full_name}
                          </span>
                          {u.pin_code && (
                            <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-md bg-slate-900 text-white">
                              {u.pin_code}
                            </span>
                          )}
                          {u.role === "admin" && (
                            <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                              Адмін
                            </span>
                          )}
                          <input
                            type="text"
                            defaultValue={u.card_code ?? ""}
                            placeholder="Код картки"
                            title="Код картки працівника"
                            onBlur={async (e) => {
                              const val = e.target.value.trim() || null;
                              if ((u.card_code ?? null) === val) return;
                              await fetch(`/api/users/${u.id}`, {
                                method: "PATCH",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ card_code: val }),
                              });
                              onUsersChanged();
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                (e.target as HTMLInputElement).blur();
                              }
                            }}
                            className="w-24 px-2 py-0.5 rounded-md border border-slate-200 bg-slate-50 text-xs font-mono text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
                          />
                        </div>
                        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                          {dept && (
                            <span
                              className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${dept.badgeBg} ${dept.badgeText}`}
                            >
                              {dept.name}
                            </span>
                          )}
                          {isAllExceptAcc ? (
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                              + Усі окрім Бухгалтерії
                            </span>
                          ) : (
                            userExtraIds.map((id) => {
                              const sd = DEPARTMENT_MAP[id];
                              if (!sd) return null;
                              return (
                                <span
                                  key={id}
                                  className={`text-[11px] font-medium px-2 py-0.5 rounded-full opacity-85 ${sd.badgeBg} ${sd.badgeText}`}
                                >
                                  + {sd.shortName}
                                </span>
                              );
                            })
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEdit(u)}
                          title="Змінити пароль або відділ"
                          className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        {u.id !== currentUser.id && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleToggleActive(u)}
                              className="px-2 py-1 rounded-lg text-xs font-medium border border-slate-200 hover:bg-slate-100"
                            >
                              {u.is_active ? "Вимк." : "Увімк."}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(u)}
                              title="Видалити"
                              className="p-2 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
                {filteredUsers.length === 0 && (
                  <div className="p-6 text-center text-sm text-slate-400">
                    Працівників не знайдено
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === "add" && (
            <form onSubmit={handleSaveSingle} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    ПІБ працівника *
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Іван Петренко"
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Пароль (3 цифри) *
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Наприклад: 482"
                      required={!editingUser}
                      className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono font-bold tracking-widest"
                    />
                    <button
                      type="button"
                      onClick={() => setPassword(randomPin3())}
                      title="Згенерувати випадкові 3 цифри"
                      className="px-3 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700"
                    >
                      <Dices className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Основний відділ *
                  </label>
                  <select
                    value={department}
                    onChange={(e) => {
                      const nextPrimary = e.target.value as DepartmentId;
                      setDepartment(nextPrimary);
                      setExtraDepts((prev) =>
                        prev.filter((d) => d !== nextPrimary)
                      );
                    }}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {DEPARTMENTS.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="text-sm font-medium text-slate-700">
                      Додаткові відділи (можна обрати кілька)
                    </label>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={selectAllExceptAccounting}
                        className="px-2.5 py-1 rounded-lg bg-indigo-100 hover:bg-indigo-200 text-indigo-900 text-xs font-semibold transition"
                      >
                        Усі окрім Бухгалтерії
                      </button>
                      <button
                        type="button"
                        onClick={selectAllOtherDepts}
                        className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-medium transition"
                      >
                        Усі
                      </button>
                      {extraDepts.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setExtraDepts([])}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-rose-50 text-rose-600 text-xs font-medium transition"
                        >
                          Очистити
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {DEPARTMENTS.filter((d) => d.id !== department).map((d) => {
                      const active = extraDepts.includes(d.id);
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => toggleExtraDept(d.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition ${
                            active
                              ? "bg-zinc-900 text-white border-zinc-900 shadow-xs"
                              : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                          }`}
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: d.color }}
                          />
                          <span>{d.name}</span>
                          {active && <Check className="w-3.5 h-3.5" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Роль
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="employee">Працівник</option>
                    <option value="admin">Адміністратор</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Telegram Chat ID (опціонально)
                  </label>
                  <input
                    type="text"
                    value={telegramChatId}
                    onChange={(e) => setTelegramChatId(e.target.value)}
                    placeholder="Наприклад: 123456789"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                {editingUser && (
                  <button
                    type="button"
                    onClick={() => {
                      resetForm();
                      setTab("list");
                    }}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm"
                  >
                    Скасувати
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60"
                >
                  <Check className="w-4 h-4" />
                  {saving
                    ? "Збереження..."
                    : editingUser
                      ? "Зберегти зміни"
                      : "Додати працівника"}
                </button>
              </div>
            </form>
          )}

          {tab === "bulk" && (
            <form onSubmit={handleBulkImport} className="space-y-3">
              <p className="text-xs text-slate-600 leading-relaxed">
                Вставте список по одному в рядок у форматі:
                <br />
                <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">
                  ПІБ; відділ; 3-значний код (опціонально)
                </code>
                <br />
                Якщо код не вказати — згенерується автоматично з 3 цифр.
              </p>

              <textarea
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                rows={8}
                placeholder={`Петро Сидоренко; Виробництво; 201\nМарія Іваненко; Дизайн; 202\nОлег Коваль; Рулонка`}
                className="w-full p-3 rounded-xl border border-slate-300 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
              />

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving || !bulkText.trim()}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60"
                >
                  <Upload className="w-4 h-4" />
                  {saving ? "Імпорт..." : "Імпортувати працівників"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
