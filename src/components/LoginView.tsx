"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Lock, User, ArrowRight, ChevronDown } from "lucide-react";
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
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-sm glass-modal rounded-3xl p-6 sm:p-8">
        <div className="mb-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/75 border border-white/90 text-xs font-medium text-zinc-600 mb-3">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            Робоча дошка
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
            Вхід у систему
          </h1>
          <p className="text-sm text-zinc-500 mt-1">
            Оберіть своє ім&apos;я та введіть 3-значний код
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="relative">
            <label className="block text-xs font-medium text-zinc-600 mb-1.5">
              Ім&apos;я та прізвище
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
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
                className="w-full pl-10 pr-9 py-3 rounded-2xl bg-white/80 border border-white/90 text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900/15 focus:bg-white text-base transition"
              />
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(e) => {
                  e.preventDefault();
                  setShowDropdown((v) => !v);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 p-1"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>

            {showDropdown && filteredDirectory.length > 0 && (
              <div className="absolute z-20 mt-1.5 w-full max-h-56 overflow-y-auto glass-modal rounded-2xl divide-y divide-zinc-200/50">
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
                      className="w-full text-left px-3.5 py-2.5 hover:bg-white/90 flex items-center justify-between gap-2 transition"
                    >
                      <span className="text-sm font-medium text-zinc-900 truncate">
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
            <label className="block text-xs font-medium text-zinc-600 mb-1.5">
              Код доступу (3 цифри)
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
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
                className="w-full pl-10 pr-3.5 py-3 rounded-2xl bg-white/80 border border-white/90 text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900/15 focus:bg-white text-center text-xl tracking-[0.45em] font-semibold transition"
              />
            </div>
            <p className="text-[11px] text-zinc-400 mt-1.5 text-center">
              Вводиться один раз — далі вхід автоматичний
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-2xl bg-rose-50/90 border border-rose-200/80 text-rose-700 text-sm">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-2xl bg-zinc-900 hover:bg-zinc-800 active:scale-[0.99] text-white font-medium flex items-center justify-center gap-2 transition disabled:opacity-60 shadow-lg shadow-zinc-900/15"
          >
            <span>{loading ? "Вхід..." : "Увійти"}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        {storageMode === "local" && (
          <div className="mt-5 p-3 rounded-2xl bg-white/60 border border-white/80 text-xs text-zinc-600">
            Адміністратор / код: <strong className="font-mono">777</strong>
          </div>
        )}
      </div>
    </div>
  );
}
