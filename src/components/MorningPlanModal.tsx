"use client";

import React, { useCallback, useState } from "react";
import { X, Sun, Plus, Trash2, Mic, MicOff, Loader2 } from "lucide-react";
import { DEPARTMENT_MAP, SafeUser } from "@/lib/types";
import {
  splitVoiceToTasks,
  useAiAudioRecorder,
  useVoiceRecognition,
} from "@/lib/voice";

interface MorningPlanModalProps {
  currentUser: SafeUser;
  aiVoiceEnabled?: boolean;
  onClose: () => void;
  onCreated: () => void;
}

export function MorningPlanModal({
  currentUser,
  aiVoiceEnabled = false,
  onClose,
  onCreated,
}: MorningPlanModalProps) {
  const [items, setItems] = useState<string[]>(["", "", ""]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dept = DEPARTMENT_MAP[currentUser.department];

  const handleVoiceSegment = useCallback((segment: string) => {
    const parsed = splitVoiceToTasks(segment);
    if (parsed.length === 0) return;
    setItems((prev) => {
      const nonEmpty = prev.filter((v) => v.trim().length > 0);
      return [...nonEmpty, ...parsed];
    });
  }, []);

  const handleAiTasks = useCallback((parsed: string[]) => {
    if (parsed.length === 0) return;
    setItems((prev) => {
      const nonEmpty = prev.filter((v) => v.trim().length > 0);
      return [...nonEmpty, ...parsed];
    });
  }, []);

  const voice = useVoiceRecognition({
    keepAlive: true,
    onCommit: handleVoiceSegment,
  });

  const aiVoice = useAiAudioRecorder({
    mode: "list",
    onListResult: handleAiTasks,
  });

  const isListening = aiVoiceEnabled ? aiVoice.recording : voice.listening;
  const isProcessing = aiVoiceEnabled && aiVoice.processing;
  const voiceError = aiVoiceEnabled ? aiVoice.error : voice.error;

  function toggleMic() {
    if (aiVoiceEnabled) {
      aiVoice.toggle();
    } else {
      voice.toggle();
    }
  }

  function stopMic() {
    if (aiVoiceEnabled) {
      aiVoice.stop();
    } else {
      voice.stop();
    }
  }

  function updateItem(index: number, value: string) {
    setItems((prev) => prev.map((v, i) => (i === index ? value : v)));
  }

  function addRow() {
    setItems((prev) => [...prev, ""]);
  }

  function removeRow(index: number) {
    setItems((prev) =>
      prev.length > 1 ? prev.filter((_, i) => i !== index) : prev
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isListening) stopMic();

    const cleaned = items.map((t) => t.trim()).filter(Boolean);
    if (cleaned.length === 0) {
      setError("Впишіть або продиктуйте хоча б одну задачу на сьогодні");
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
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/30 backdrop-blur-md p-0 sm:p-4">
      <div className="w-full sm:max-w-lg glass-modal rounded-t-3xl sm:rounded-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-amber-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center">
              <Sun className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                План на день (кілька задач)
              </h2>
              <p className="text-xs text-slate-500">
                Відділ:{" "}
                <span className="font-medium text-slate-700">{dept.name}</span>{" "}
                → усі задачі підуть у «Виконати»
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopMic();
              onClose();
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white/70"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="p-5 space-y-3 overflow-y-auto flex-1"
        >
          {/* Voice dictation block */}
          <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2">
            <button
              type="button"
              disabled={isProcessing}
              onClick={toggleMic}
              className={`w-full py-3 px-4 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition disabled:opacity-70 ${
                isListening
                  ? "bg-rose-600 hover:bg-rose-700 text-white animate-pulse"
                  : "bg-zinc-900 hover:bg-zinc-800 text-white shadow-xs"
              }`}
            >
              {isProcessing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  ШІ формує список задач...
                </>
              ) : isListening ? (
                <>
                  <MicOff className="w-4 h-4" />
                  Зупинити запис (говоріть...)
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4" />
                  {aiVoiceEnabled
                    ? "Продиктувати список голосом (ШІ)"
                    : "Продиктувати список голосом"}
                </>
              )}
            </button>

            {!aiVoiceEnabled && voice.interimText && (
              <div className="text-xs text-blue-900 bg-white/90 px-3 py-2 rounded-lg border border-blue-100 italic">
                «{voice.interimText}...»
              </div>
            )}

            {voiceError ? (
              <div className="text-xs text-rose-600">{voiceError}</div>
            ) : (
              <p className="text-[11px] text-slate-500 text-center">
                {aiVoiceEnabled
                  ? "Говоріть вільно звичайними словами — ШІ сам красиво оформить кожну задачу окремим рядком."
                  : "Диктуйте через паузу або слова «потім», «далі», «також» — кожна задача стане окремим рядком."}
              </p>
            )}
          </div>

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
              onClick={() => {
                stopMic();
                onClose();
              }}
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
