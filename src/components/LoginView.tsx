"use client";

import React, { useEffect, useMemo, useState } from "react";
import { LayoutGrid, Lock, User, LogIn, ChevronDown } from "lucide-react";
import { DEPARTMENT_MAP, DirectoryUser, SafeUser } from "@/lib/types";

interface LoginViewProps {
  storageMode: "supabase" | "local";
  onLoggedIn: (user: SafeUser) => void;
}

export function LoginView({ storageMode, onLoggedIn }: LoginViewProps) {
  const [directory, setDirectory] = useState<DirectoryUser[]>([]);
  const [identifier, setIdentifier] = useState("");
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [showDropdown, setShowDropdown] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch("/api/auth/directory")
      .then((r) => r.json())
      .then((d) => setDirectory(d.users || []))
      .catch(() => {});
  }, []);

  const filteredDirectory = useMemo(() => {
    const q = identifier.trim().toLowerCase();
    if (!q) return directory;
    return directory.filter((u) => u.full_name.toLowerCase().includes(q));
  }, [directory, identifier]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: selectedUserId || identifier,
          password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Помилка входу");
      } else {
        onLoggedIn(data.user);
      }
    } catch {
      setError("Не вдалося з'єднатися з сервером");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-100 via-blue-50 to-indigo-100 p-4">
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-xl border border-slate-200/80 p-6 sm:p-8">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-lg shadow-blue-600/25 mb-3">
            <LayoutGrid className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Канбан Команди</h1>
          <p className="text-sm text-slate-500 mt-1">
            Оберіть своє ім&apos;я та введіть 3-значний код
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="relative">
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Ім&apos;я та прізвище
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={identifier}
                onFocus={() => setShowDropdown(true)}
                onBlur={() => setTimeout(() => setShowDropdown(false), 180)}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  setSelectedUserId(null);
                  setShowDropdown(true);
                }}
                placeholder="Почніть вводити прізвище..."
                autoComplete="off"
                required
                className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-base"
              />
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(e) => {
                  e.preventDefault();
                  setShowDropdown((v) => !v);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 p-1"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>

            {showDropdown && filteredDirectory.length > 0 && (
              <div className="absolute z-20 mt-1 w-full max-h-56 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-lg divide-y divide-slate-100">
                {filteredDirectory.map((u) => {
                  const dept = DEPARTMENT_MAP[u.department];
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setIdentifier(u.full_name);
                        setSelectedUserId(u.id);
                        setShowDropdown(false);
                      }}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-blue-50 flex items-center justify-between gap-2 transition"
                    >
                      <span className="text-sm font-medium text-slate-900 truncate">
                        {u.full_name}
                      </span>
                      {dept && (
                        <span
                          className={`text-[10px] font-medium px-2 py-0.5 rounded-full shrink-0 ${dept.badgeBg} ${dept.badgeText}`}
                        >
                          {dept.shortName}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Пароль (3 цифри)
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={12}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="•••"
                autoComplete="current-password"
                required
                className="w-full pl-10 pr-3.5 py-3 rounded-xl border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-center text-xl tracking-[0.4em] font-bold"
              />
            </div>
            <p className="text-[11px] text-slate-400 mt-1.5 text-center">
              Вводиться один раз — далі вхід автоматичний
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-semibold flex items-center justify-center gap-2 transition disabled:opacity-60 shadow-md shadow-blue-600/20"
          >
            <LogIn className="w-4 h-4" />
            {loading ? "Вхід..." : "Увійти"}
          </button>
        </form>

        {storageMode === "local" && (
          <div className="mt-5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
            <div className="font-semibold text-slate-700">
              Доступ адміністратора:
            </div>
            <div>
              <code className="font-mono bg-white px-1.5 py-0.5 rounded border">
                Адміністратор
              </code>{" "}
              (або <code className="font-mono bg-white px-1 py-0.5 rounded border">admin</code>) / код:{" "}
              <code className="font-mono bg-white px-1.5 py-0.5 rounded border font-bold">
                777
              </code>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
