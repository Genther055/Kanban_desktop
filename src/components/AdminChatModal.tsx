"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  X,
  MessageCircle,
  Send,
  Mic,
  MicOff,
  Loader2,
  Search,
  ArrowLeft,
  Check,
  CheckCheck,
} from "lucide-react";
import {
  AdminChatMessage,
  DEPARTMENT_MAP,
  SafeUser,
} from "@/lib/types";
import {
  formatPresenceLabel,
  formatTimeShort,
  isUserOnline,
} from "@/lib/time";
import {
  AiTranscribeSingleResult,
  useAiAudioRecorder,
  useVoiceRecognition,
} from "@/lib/voice";

interface AdminChatModalProps {
  currentUser: SafeUser;
  users: SafeUser[];
  aiVoiceEnabled?: boolean;
  initialThreadUserId?: string | null;
  initialDraft?: string;
  onUnreadChanged?: (count: number) => void;
  onClose: () => void;
}

export function AdminChatModal({
  currentUser,
  users,
  aiVoiceEnabled = false,
  initialThreadUserId = null,
  initialDraft = "",
  onUnreadChanged,
  onClose,
}: AdminChatModalProps) {
  const isAdmin = currentUser.role === "admin";

  const [messages, setMessages] = useState<AdminChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(
    isAdmin ? initialThreadUserId : currentUser.id
  );
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState(initialDraft);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const prevMsgCountRef = useRef(0);

  const handleVoiceSegment = useCallback((segment: string) => {
    const clean = segment.trim();
    if (!clean) return;
    const formatted = clean.charAt(0).toUpperCase() + clean.slice(1);
    setDraft((prev) => (prev.trim() ? `${prev.trim()} ${clean}` : formatted));
  }, []);

  const handleAiResult = useCallback((res: AiTranscribeSingleResult) => {
    const text = [res.title, res.description].filter(Boolean).join(". ").trim();
    if (text) {
      setDraft((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
    }
  }, []);

  const voice = useVoiceRecognition({
    keepAlive: true,
    onCommit: handleVoiceSegment,
  });

  const aiVoice = useAiAudioRecorder({
    mode: "single",
    onSingleResult: handleAiResult,
  });

  const isRecording = aiVoiceEnabled ? aiVoice.recording : voice.listening;
  const isProcessing = aiVoiceEnabled && aiVoice.processing;

  const markThreadRead = useCallback(
    async (threadId: string) => {
      try {
        await fetch("/api/chat", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ thread_user_id: threadId }),
        });
      } catch {
        // ignore
      }
    },
    []
  );

  const fetchChat = useCallback(async () => {
    try {
      const res = await fetch(`/api/chat?t=${Date.now()}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      const list: AdminChatMessage[] = data.messages || [];
      setMessages(list);
      onUnreadChanged?.(data.unreadCount || 0);
    } finally {
      setLoading(false);
    }
  }, [onUnreadChanged]);

  useEffect(() => {
    fetchChat();
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchChat();
      }
    }, 5_000);
    return () => clearInterval(interval);
  }, [fetchChat]);

  // Автоматично позначаємо відкритий діалог як прочитаний
  useEffect(() => {
    if (!selectedThreadId) return;
    const hasUnreadInThread = messages.some((m) =>
      m.thread_user_id === selectedThreadId &&
      (isAdmin ? !m.read_by_admin : !m.read_by_user)
    );
    if (hasUnreadInThread) {
      markThreadRead(selectedThreadId).then(() => fetchChat());
    }
  }, [selectedThreadId, messages, isAdmin, markThreadRead, fetchChat]);

  // Скролимо вниз при відкритті діалогу або новому повідомленні
  const activeMessages = useMemo(() => {
    if (!selectedThreadId) return [];
    return messages.filter((m) => m.thread_user_id === selectedThreadId);
  }, [messages, selectedThreadId]);

  useEffect(() => {
    if (activeMessages.length !== prevMsgCountRef.current) {
      prevMsgCountRef.current = activeMessages.length;
      setTimeout(() => {
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 40);
    }
  }, [activeMessages.length, selectedThreadId]);

  // Список колег для адміністратора (спочатку активні переписки за часом, далі всі інші)
  const colleagues = useMemo(() => {
    if (!isAdmin) return [];
    const q = search.trim().toLowerCase();

    const byUser = new Map<
      string,
      {
        lastMsg: AdminChatMessage | null;
        unread: number;
      }
    >();

    for (const m of messages) {
      const prev = byUser.get(m.thread_user_id) || {
        lastMsg: null,
        unread: 0,
      };
      prev.lastMsg = m;
      if (!m.read_by_admin) prev.unread += 1;
      byUser.set(m.thread_user_id, prev);
    }

    return users
      .filter((u) => u.is_active && u.id !== currentUser.id && u.username !== "admin")
      .filter((u) => {
        if (!q) return true;
        const deptName = DEPARTMENT_MAP[u.department]?.name ?? "";
        return (
          u.full_name.toLowerCase().includes(q) ||
          deptName.toLowerCase().includes(q)
        );
      })
      .map((u) => {
        const meta = byUser.get(u.id) || { lastMsg: null, unread: 0 };
        const lastMs = meta.lastMsg
          ? new Date(meta.lastMsg.created_at).getTime()
          : 0;
        return {
          user: u,
          lastMsg: meta.lastMsg,
          unread: meta.unread,
          lastMs,
        };
      })
      .sort((a, b) => {
        if (a.unread !== b.unread) return b.unread - a.unread;
        if (a.lastMs !== b.lastMs) return b.lastMs - a.lastMs;
        return a.user.full_name.localeCompare(b.user.full_name, "uk");
      });
  }, [isAdmin, users, messages, search, currentUser.id]);

  // На ПК/планшеті адміну автоматично відкриваємо перший діалог, якщо є переписки
  useEffect(() => {
    if (!isAdmin || selectedThreadId || loading) return;
    if (
      typeof window !== "undefined" &&
      window.innerWidth >= 768 &&
      colleagues.length > 0 &&
      colleagues[0].lastMsg
    ) {
      setSelectedThreadId(colleagues[0].user.id);
    }
  }, [isAdmin, selectedThreadId, loading, colleagues]);

  const activeColleague = useMemo(
    () =>
      isAdmin && selectedThreadId
        ? users.find((u) => u.id === selectedThreadId) || null
        : null,
    [isAdmin, selectedThreadId, users]
  );

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const combined = [
      draft.trim(),
      voice.listening ? voice.interimText.trim() : "",
    ]
      .filter(Boolean)
      .join(" ")
      .trim();
    if (voice.listening) voice.stop();
    if (aiVoice.recording) aiVoice.stop();

    if (!combined || !selectedThreadId) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: combined,
          ...(isAdmin ? { thread_user_id: selectedThreadId } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Не вдалося надіслати");
      } else {
        setDraft("");
        if (data.message) {
          setMessages((prev) => [...prev, data.message]);
        }
        fetchChat();
      }
    } catch {
      setError("Помилка з'єднання");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/35 backdrop-blur-md p-0 sm:p-4">
      <div
        className={`w-full ${
          isAdmin ? "sm:max-w-4xl" : "sm:max-w-lg"
        } glass-modal rounded-t-3xl sm:rounded-3xl h-[88vh] sm:h-[82vh] max-h-[760px] flex flex-col overflow-hidden`}
      >
        {/* Top Modal Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-zinc-200 bg-white/75">
          <div className="flex items-center gap-2.5 min-w-0">
            {isAdmin && selectedThreadId && (
              <button
                type="button"
                onClick={() => setSelectedThreadId(null)}
                className="md:hidden p-1.5 -ml-1 rounded-xl text-zinc-600 hover:bg-zinc-100"
                title="До списку чатів"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <MessageCircle className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-zinc-900 truncate">
                {isAdmin
                  ? activeColleague
                    ? activeColleague.full_name
                    : "Чати з колегами"
                  : "Чат з адміністратором"}
              </h2>
              <p className="text-[11px] text-zinc-500 truncate">
                {isAdmin
                  ? activeColleague
                    ? `${DEPARTMENT_MAP[activeColleague.department]?.name ?? activeColleague.department} · ${formatPresenceLabel(activeColleague.last_seen_at).label}`
                    : "Уточнення та пряме листування з працівниками"
                  : "Напишіть або надиктуйте уточнення — адміністратор отримає сповіщення"}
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
            className="p-2 rounded-xl text-zinc-400 hover:text-zinc-800 hover:bg-zinc-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Main Chat Layout */}
        <div
          className={`flex-1 min-h-0 flex ${
            isAdmin ? "md:grid md:grid-cols-[280px_1fr]" : "flex-col"
          }`}
        >
          {/* Left Sidebar for Admins (Colleague Threads) */}
          {isAdmin && (
            <div
              className={`w-full md:w-auto border-r border-zinc-200 bg-white/60 flex flex-col min-h-0 ${
                selectedThreadId ? "hidden md:flex" : "flex"
              }`}
            >
              <div className="p-3 border-b border-zinc-200/80">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Пошук працівника або відділу..."
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-white border border-zinc-300 text-xs focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-zinc-100">
                {colleagues.map(({ user: col, lastMsg, unread }) => {
                  const dept = DEPARTMENT_MAP[col.department];
                  const active = selectedThreadId === col.id;
                  const online = isUserOnline(col.last_seen_at);
                  return (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => {
                        setSelectedThreadId(col.id);
                        prevMsgCountRef.current = 0;
                      }}
                      className={`w-full px-3.5 py-3 text-left flex items-start justify-between gap-2 transition ${
                        active
                          ? "bg-blue-50/90"
                          : unread > 0
                            ? "bg-amber-50/50 hover:bg-white"
                            : "hover:bg-white/90"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              online ? "bg-emerald-500" : "bg-zinc-300"
                            }`}
                          />
                          <span className="text-xs sm:text-sm font-semibold text-zinc-900 truncate">
                            {col.full_name}
                          </span>
                        </div>

                        <div className="mt-0.5 flex items-center gap-1.5">
                          {dept && (
                            <span
                              className={`text-[10px] font-medium px-1.5 py-0.2 rounded-full ${dept.badgeBg} ${dept.badgeText}`}
                            >
                              {dept.shortName}
                            </span>
                          )}
                          {lastMsg && (
                            <span className="text-[10px] text-zinc-400">
                              {formatTimeShort(lastMsg.created_at)}
                            </span>
                          )}
                        </div>

                        <div className="mt-1 text-xs text-zinc-500 truncate">
                          {lastMsg ? (
                            <>
                              {lastMsg.sender_role === "admin" && (
                                <span className="text-zinc-400">Ви: </span>
                              )}
                              <span
                                className={
                                  unread > 0
                                    ? "font-semibold text-zinc-900"
                                    : ""
                                }
                              >
                                {lastMsg.text}
                              </span>
                            </>
                          ) : (
                            <span className="text-zinc-400 italic text-[11px]">
                              Натисніть, щоб написати
                            </span>
                          )}
                        </div>
                      </div>

                      {unread > 0 && (
                        <span className="shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-rose-600 text-white text-[11px] font-bold flex items-center justify-center">
                          {unread}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Right / Main Conversation Pane */}
          {(!isAdmin || selectedThreadId) ? (
            <div className="flex-1 flex flex-col min-h-0 bg-slate-50/60">
              {/* Messages Scroll Area */}
              <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-2.5">
                {loading ? (
                  <div className="py-12 flex items-center justify-center gap-2 text-xs text-zinc-400">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Завантаження повідомлень...
                  </div>
                ) : activeMessages.length === 0 ? (
                  <div className="py-12 text-center space-y-2 px-4">
                    <div className="w-11 h-11 rounded-2xl bg-blue-100 text-blue-600 flex items-center justify-center mx-auto">
                      <MessageCircle className="w-5 h-5" />
                    </div>
                    <p className="text-sm font-semibold text-zinc-700">
                      {isAdmin
                        ? `Почніть діалог із ${activeColleague?.full_name ?? "колегою"}`
                        : "Маєте уточнення або питання до адміністратора?"}
                    </p>
                    <p className="text-xs text-zinc-500 max-w-xs mx-auto">
                      {isAdmin
                        ? "Колега миттєво отримає Push-сповіщення на свій пристрій."
                        : "Напишіть текстом або натисніть мікрофон 🎤 — адміністратор одразу побачить хто пише і відповість вам тут."}
                    </p>
                  </div>
                ) : (
                  activeMessages.map((msg) => {
                    const isOwnSide = isAdmin
                      ? msg.sender_role === "admin"
                      : msg.sender_id === currentUser.id;
                    const isReadByOther = isAdmin
                      ? msg.read_by_user
                      : msg.read_by_admin;

                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          isOwnSide ? "items-end" : "items-start"
                        }`}
                      >
                        <div
                          className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-3.5 py-2.5 shadow-2xs ${
                            isOwnSide
                              ? "bg-blue-600 text-white rounded-br-md"
                              : "bg-white border border-zinc-200 text-zinc-900 rounded-bl-md"
                          }`}
                        >
                          <div
                            className={`text-[10px] font-semibold mb-0.5 ${
                              isOwnSide ? "text-blue-100" : "text-blue-700"
                            }`}
                          >
                            {msg.sender_name}
                            {msg.sender_role === "admin" && !isOwnSide
                              ? " · Адміністратор"
                              : ""}
                          </div>

                          <div className="text-xs sm:text-sm whitespace-pre-wrap break-words leading-relaxed">
                            {msg.text}
                          </div>

                          <div
                            className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                              isOwnSide ? "text-blue-100" : "text-zinc-400"
                            }`}
                          >
                            <span>{formatTimeShort(msg.created_at)}</span>
                            {isOwnSide &&
                              (isReadByOther ? (
                                <CheckCheck className="w-3.5 h-3.5" />
                              ) : (
                                <Check className="w-3.5 h-3.5 opacity-80" />
                              ))}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              {(error || voice.error || aiVoice.error) && (
                <div className="px-4 py-1.5 bg-rose-50 border-t border-rose-200 text-xs text-rose-700">
                  {error || aiVoice.error || voice.error}
                </div>
              )}

              {/* Bottom Input Form */}
              <form
                onSubmit={handleSend}
                className="p-3 bg-white border-t border-zinc-200 flex items-end gap-2"
              >
                <textarea
                  rows={1}
                  value={
                    voice.listening && voice.interimText
                      ? draft
                        ? `${draft} ${voice.interimText}`
                        : voice.interimText
                      : draft
                  }
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSend(e);
                    }
                  }}
                  placeholder={
                    isProcessing
                      ? "ШІ розшифровує голос..."
                      : isRecording
                        ? "Слухаю... Говоріть повідомлення"
                        : "Напишіть повідомлення..."
                  }
                  className="flex-1 max-h-28 min-h-[40px] px-3.5 py-2 rounded-2xl bg-slate-50 border border-zinc-300 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:bg-white focus:border-blue-500 resize-none"
                />

                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() =>
                    aiVoiceEnabled ? aiVoice.toggle() : voice.toggle()
                  }
                  title="Надиктувати повідомлення голосом"
                  className={`p-2.5 rounded-2xl transition shrink-0 ${
                    isRecording
                      ? "bg-rose-500 text-white animate-pulse"
                      : "bg-slate-100 hover:bg-slate-200 text-zinc-700"
                  }`}
                >
                  {isProcessing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : isRecording ? (
                    <MicOff className="w-4 h-4" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                </button>

                <button
                  type="submit"
                  disabled={
                    sending ||
                    (!draft.trim() && !voice.interimText.trim())
                  }
                  className="px-4 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition disabled:opacity-40 shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span className="hidden sm:inline">Надіслати</span>
                </button>
              </form>
            </div>
          ) : (
            <div className="hidden md:flex flex-1 items-center justify-center p-8 text-center text-sm text-zinc-400 bg-slate-50/50">
              Оберіть колегу ліворуч, щоб переглянути листування або написати повідомлення
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
