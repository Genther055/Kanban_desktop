"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  X,
  LifeBuoy,
  Mic,
  MicOff,
  Loader2,
  Send,
  CheckCircle2,
  RotateCcw,
} from "lucide-react";
import {
  DEPARTMENT_MAP,
  SafeUser,
  SupportTicketRecord,
  SupportTicketStatus,
} from "@/lib/types";
import { formatFullDateTime } from "@/lib/time";
import {
  AiTranscribeSingleResult,
  useAiAudioRecorder,
  useVoiceRecognition,
} from "@/lib/voice";

interface SupportModalProps {
  currentUser: SafeUser;
  aiVoiceEnabled?: boolean;
  onClose: () => void;
  onSubmitted?: (msg: string) => void;
}

export function SupportModal({
  currentUser,
  aiVoiceEnabled = false,
  onClose,
  onSubmitted,
}: SupportModalProps) {
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [tableMissing, setTableMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [messageText, setMessageText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"open" | "resolved" | "all">("open");

  const isAdmin = currentUser.role === "admin";

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/support");
      if (res.ok) {
        const data = await res.json();
        setTickets(data.tickets || []);
        setTableMissing(Boolean(data.tableMissing));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const handleVoiceCommit = useCallback((segment: string) => {
    const clean = segment.trim();
    if (!clean) return;
    const formatted = clean.charAt(0).toUpperCase() + clean.slice(1);
    setMessageText((prev) =>
      prev.trim() ? `${prev.trim()} ${clean}` : formatted
    );
  }, []);

  const handleAiResult = useCallback((res: AiTranscribeSingleResult) => {
    const combined = [res.title, res.description].filter(Boolean).join(". ");
    if (combined) {
      setMessageText((prev) =>
        prev.trim() ? `${prev.trim()} ${combined}` : combined
      );
    }
  }, []);

  const voice = useVoiceRecognition({
    keepAlive: true,
    onCommit: handleVoiceCommit,
  });

  const aiVoice = useAiAudioRecorder({
    mode: "single",
    onSingleResult: handleAiResult,
  });

  const isRecording = aiVoiceEnabled ? aiVoice.recording : voice.listening;
  const isProcessing = aiVoiceEnabled && aiVoice.processing;
  const voiceError = aiVoiceEnabled ? aiVoice.error : voice.error;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const combined = [messageText.trim(), voice.interimText.trim()]
      .filter(Boolean)
      .join(" ")
      .trim();
    if (voice.listening) voice.stop();
    if (aiVoice.recording) aiVoice.stop();

    if (!combined) {
      setError("Напишіть або продиктуйте, з чим потрібна допомога");
      return;
    }

    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: combined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Не вдалося надіслати");
      } else {
        setMessageText("");
        onSubmitted?.("Повідомлення надіслано в техпідтримку!");
        loadTickets();
      }
    } catch {
      setError("Помилка з'єднання");
    } finally {
      setSending(false);
    }
  }

  async function handleToggleStatus(
    id: string,
    nextStatus: SupportTicketStatus
  ) {
    const res = await fetch("/api/support", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status: nextStatus }),
    });
    if (res.ok) {
      loadTickets();
    }
  }

  const openCount = useMemo(
    () => tickets.filter((t) => t.status === "open").length,
    [tickets]
  );

  const visibleTickets = useMemo(() => {
    if (!isAdmin || filter === "all") return tickets;
    return tickets.filter((t) => t.status === filter);
  }, [tickets, isAdmin, filter]);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/35 backdrop-blur-md p-0 sm:p-4">
      <div className="w-full sm:max-w-lg glass-modal rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-zinc-900 text-white flex items-center justify-center">
              <LifeBuoy className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-zinc-900">
                Технічна підтримка
              </h2>
              <p className="text-xs text-zinc-500">
                {isAdmin
                  ? `Звернення від колег (нових: ${openCount})`
                  : "Повідомте про проблему або побажання голосом чи текстом"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              voice.stop();
              aiVoice.stop();
              onClose();
            }}
            className="p-1.5 rounded-xl text-zinc-400 hover:text-zinc-700 hover:bg-white/70"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {tableMissing && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              Таблиця <code className="font-mono">support_tickets</code> ще не
              створена в Supabase. Виконайте SQL-скрипт у SQL Editor.
            </div>
          )}

          {/* New message form (available for everyone) */}
          <form
            onSubmit={handleSubmit}
            className="p-3.5 rounded-2xl bg-white/80 border border-white space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-zinc-700">
                Написати або надиктувати повідомлення
              </label>
              <button
                type="button"
                disabled={isProcessing}
                onClick={() =>
                  aiVoiceEnabled ? aiVoice.toggle() : voice.toggle()
                }
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                  isRecording
                    ? "bg-rose-600 text-white animate-pulse"
                    : "bg-zinc-900/8 text-zinc-800 hover:bg-zinc-900/15"
                }`}
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Обробка...
                  </>
                ) : isRecording ? (
                  <>
                    <MicOff className="w-3.5 h-3.5" />
                    Стоп
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5" />
                    Голосом
                  </>
                )}
              </button>
            </div>

            <textarea
              value={
                voice.listening && voice.interimText
                  ? messageText
                    ? `${messageText} ${voice.interimText}`
                    : voice.interimText
                  : messageText
              }
              onChange={(e) => setMessageText(e.target.value)}
              rows={3}
              placeholder="Наприклад: не приходить сповіщення, або хотілося б додати..."
              className="w-full px-3 py-2 rounded-xl bg-white border border-zinc-200 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900/15"
            />

            {(error || voiceError) && (
              <div className="text-xs text-rose-600">{error || voiceError}</div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={sending || (!messageText.trim() && !voice.interimText.trim())}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold transition disabled:opacity-45"
              >
                <Send className="w-3.5 h-3.5" />
                {sending ? "Надсилання..." : "Надіслати в підтримку"}
              </button>
            </div>
          </form>

          {/* Admin filter tabs */}
          {isAdmin && (
            <div className="flex items-center gap-1.5">
              {(
                [
                  ["open", `Нові (${openCount})`],
                  [
                    "resolved",
                    `Вирішені (${tickets.length - openCount})`,
                  ],
                  ["all", `Усі (${tickets.length})`],
                ] as ["open" | "resolved" | "all", string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition ${
                    filter === key
                      ? "bg-zinc-900 text-white"
                      : "bg-white/75 text-zinc-600 border border-white"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {/* Ticket list */}
          <div className="space-y-2.5">
            {loading ? (
              <div className="p-6 text-center text-xs text-zinc-400">
                Завантаження...
              </div>
            ) : visibleTickets.length === 0 ? (
              <div className="p-6 text-center text-xs text-zinc-400">
                {isAdmin
                  ? "Немає звернень у цій категорії"
                  : "Ви ще не надсилали звернень"}
              </div>
            ) : (
              visibleTickets.map((t) => {
                const dept = DEPARTMENT_MAP[t.department];
                const isResolved = t.status === "resolved";
                return (
                  <div
                    key={t.id}
                    className={`p-3.5 rounded-2xl border space-y-2 ${
                      isResolved
                        ? "bg-white/60 border-white opacity-80"
                        : "bg-white/90 border-white shadow-xs"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-xs text-zinc-900">
                          {t.user_name}
                        </span>
                        {dept && (
                          <span
                            className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${dept.badgeBg} ${dept.badgeText}`}
                          >
                            {dept.shortName}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-zinc-400">
                        {formatFullDateTime(t.created_at)}
                      </span>
                    </div>

                    <p className="text-sm text-zinc-800 whitespace-pre-wrap break-words">
                      {t.message}
                    </p>

                    <div className="flex items-center justify-between pt-1">
                      {isResolved ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Вирішено
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium text-amber-700">
                          Очікує розгляду
                        </span>
                      )}

                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleStatus(
                              t.id,
                              isResolved ? "open" : "resolved"
                            )
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                            isResolved
                              ? "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
                              : "bg-emerald-600 text-white hover:bg-emerald-700"
                          }`}
                        >
                          {isResolved ? (
                            <>
                              <RotateCcw className="w-3 h-3" />
                              Повернути
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Вирішено
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
