"use client";

import React, { useState } from "react";
import { X, Sun, Plus, Trash2 } from "lucide-react";
import { DEPARTMENT_MAP, SafeUser } from "@/lib/types";

interface MorningPlanModalProps {
  currentUser: SafeUser;
  onClose: () => void;
  onCreated: () => void;
}

export function MorningPlanModal({
  currentUser,
  onClose,
  onCreated,
}: MorningPlanModalProps) {
  const [items, setItems] = useState<string[]>(["", "", ""]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dept = DEPARTMENT_MAP[currentUser.department];

  function updateItem(index: number, value: string) {
    setItems((prev) => prev.map((v, i) => (i === index ? value : v)));
  }

  function addRow() {
    setItems((prev) => [...prev, ""]);
  }

  function removeRow(index: number) {
    setItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = items.map((t) => t.trim()).filter(Boolean);
    if (cleaned.length === 0) {
      setError("Впишіть хоча б одну задачу на сьогодні");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tasks: cleaned.map((title) => ({
            title,
            department: currentUser.department,
            assigned_to: currentUser.id,
            priority: "normal",
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Не вдалося зберегти план");
      } else {
        onCreated();
        onClose();
      }
    } catch {
      setError("Помилка з'єднання з сервером");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-0 sm:p-4">
      <div className="w-full sm:max-w-lg bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-amber-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center">
              <Sun className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Ранковий список задач
              </h2>
              <p className="text-xs text-slate-500">
                Відділ: <span className="font-medium text-slate-700">{dept.name}</span> → колонка «Виконати»
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white/70"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3 overflow-y-auto flex-1">
          <p className="text-xs text-slate-500">
            Впишіть свої задачі на день. Час створення та ваше ім&apos;я запишуться автоматично.
          </p>

          <div className="space-y-2.5">
            {items.map((value, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <span className="w-6 text-xs font-semibold text-slate-400 text-right shrink-0">
                  {idx + 1}.
                </span>
                <input
                  type="text"
                  value={value}
                  onChange={(e) => updateItem(idx, e.target.value)}
                  placeholder={`Задача #${idx + 1}`}
                  autoFocus={idx === 0}
                  className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 text-base focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                {items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeRow(idx)}
                    className="p-2 text-slate-400 hover:text-rose-600 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={addRow}
            className="w-full py-2.5 rounded-xl border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50 text-sm font-medium flex items-center justify-center gap-1.5 transition"
          >
            <Plus className="w-4 h-4" />
            Додати ще задачу
          </button>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-medium"
            >
              Скасувати
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm disabled:opacity-60"
            >
              {saving ? "Додавання..." : "Внести в «Виконати»"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
