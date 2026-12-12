"use client";

import React, { useState } from "react";
import { X, Bell, Send, KeyRound, LogOut, CheckCircle2, Eye } from "lucide-react";
import { DEPARTMENT_MAP, SafeUser } from "@/lib/types";

interface ProfileModalProps {
  user: SafeUser;
  vapidPublicKey: string | null;
  telegramBotUsername: string | null;
  largeMode: boolean;
  onToggleLargeMode: (enabled: boolean) => void;
  onClose: () => void;
  onUpdated: (user: SafeUser) => void;
  onLogout: () => void;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function ProfileModal({
  user,
  vapidPublicKey,
  telegramBotUsername,
  largeMode,
  onToggleLargeMode,
  onClose,
  onUpdated,
  onLogout,
}: ProfileModalProps) {
  const [telegramChatId, setTelegramChatId] = useState(
    user.telegram_chat_id || ""
  );
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [pushStatus, setPushStatus] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const dept = DEPARTMENT_MAP[user.department];

  async function handleEnablePush() {
    setPushStatus(null);
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setPushStatus(
        "Цей браузер не підтримує Push. На iPhone спочатку додайте сайт на екран «Домой»."
      );
      return;
    }
    if (!vapidPublicKey) {
      setPushStatus(
        "VAPID ключі ще не налаштовані в .env.local (див. інструкцію в README)."
      );
      return;
    }

    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setPushStatus("Дозвіл на сповіщення не надано.");
        return;
      }

      const reg = await navigator.serviceWorker.ready;
      const appServerKey = urlBase64ToUint8Array(vapidPublicKey);
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey.buffer as ArrayBuffer,
      });

      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      });

      if (res.ok) {
        setPushStatus("✅ Push-сповіщення на цьому телефоні увімкнено!");
      } else {
        setPushStatus("Не вдалося зберегти Push-підписку на сервері.");
      }
    } catch (err) {
      console.error(err);
      setPushStatus("Помилка підключення Push-сповіщень.");
    }
  }

  async function handleTestNotification() {
    setFeedback(null);
    const res = await fetch("/api/push/subscribe", { method: "PUT" });
    const data = await res.json();
    if (res.ok) {
      const parts: string[] = [];
      if (data.pushSent > 0) parts.push(`Push надіслано (${data.pushSent})`);
      if (data.telegramSent) parts.push("Telegram надіслано");
      if (parts.length === 0) {
        setFeedback(
          "Тест виконано, але активних каналів ще немає (увімкніть Push або вкажіть Telegram Chat ID)."
        );
      } else {
        setFeedback(`✅ ${parts.join(" + ")}`);
      }
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          telegram_chat_id: telegramChatId,
          ...(newPassword.trim() ? { new_password: newPassword.trim() } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback(data.error || "Помилка збереження");
      } else {
        onUpdated(data.user);
        setNewPassword("");
        setFeedback("✅ Налаштування збережено");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/30 backdrop-blur-md p-0 sm:p-4">
      <div className="w-full sm:max-w-md glass-modal rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{user.full_name}</h2>
            <p className="text-xs text-slate-500">
              @{user.username} · {dept.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto flex-1">
          {/* Large / Easy mode toggle (for 60+ comfort) */}
          <div className="p-3.5 rounded-2xl bg-white/80 border border-zinc-200/80 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-zinc-900/8 text-zinc-800 flex items-center justify-center shrink-0">
                <Eye className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-zinc-900">
                  Великий шрифт і кнопки
                </div>
                <div className="text-[11px] text-zinc-500">
                  Зручніше читати й натискати на телефоні
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onToggleLargeMode(!largeMode)}
              className={`w-12 h-7 rounded-full transition p-0.5 shrink-0 ${
                largeMode ? "bg-zinc-900" : "bg-zinc-300"
              }`}
              aria-label="Перемкнути великий режим"
            >
              <div
                className={`w-6 h-6 rounded-full bg-white shadow-xs transition-transform ${
                  largeMode ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          {/* Push notifications */}
          <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2.5">
            <div className="flex items-center gap-2 font-semibold text-sm text-slate-900">
              <Bell className="w-4 h-4 text-blue-600" />
              Push-сповіщення на телефон (PWA)
            </div>
            <p className="text-xs text-slate-600">
              Отримуйте миттєві повідомлення, коли колега призначає вам задачу.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleEnablePush}
                className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                Увімкнути на цьому телефоні
              </button>
              <button
                type="button"
                onClick={handleTestNotification}
                className="px-3.5 py-2 rounded-lg bg-white border border-blue-200 text-blue-700 hover:bg-blue-50 text-xs font-medium"
              >
                Тест сповіщення
              </button>
            </div>
            {pushStatus && (
              <div className="text-xs text-slate-700 bg-white/80 p-2 rounded-lg">
                {pushStatus}
              </div>
            )}
          </div>

          {/* Telegram + Password form */}
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
                <Send className="w-4 h-4 text-sky-500" />
                Telegram Chat ID (опціонально)
              </label>
              <input
                type="text"
                value={telegramChatId}
                onChange={(e) => setTelegramChatId(e.target.value)}
                placeholder="Наприклад: 512345678"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Щоб дізнатися свій Chat ID, напишіть{" "}
                <span className="font-mono">@userinfobot</span> у Telegram
                {telegramBotUsername ? (
                  <>
                    {" "}
                    та натисніть Start у боті{" "}
                    <span className="font-mono">@{telegramBotUsername}</span>.
                  </>
                ) : (
                  "."
                )}
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
                <KeyRound className="w-4 h-4 text-slate-500" />
                Змінити пароль
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Новий пароль (залиште порожнім, якщо не змінюєте)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            {feedback && (
              <div className="p-3 rounded-xl bg-slate-100 text-xs text-slate-800 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                {feedback}
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold disabled:opacity-60"
            >
              {saving ? "Збереження..." : "Зберегти налаштування"}
            </button>
          </form>

          <div className="pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onLogout}
              className="w-full py-2.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-sm font-medium flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              Вийти з акаунта
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
