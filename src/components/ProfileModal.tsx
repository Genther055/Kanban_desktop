"use client";

import React, { useState } from "react";
import { X, Bell, LogOut, CheckCircle2, Eye, LifeBuoy } from "lucide-react";
import { DEPARTMENT_MAP, SafeUser } from "@/lib/types";

interface ProfileModalProps {
  user: SafeUser;
  vapidPublicKey: string | null;
  telegramBotUsername?: string | null;
  largeMode: boolean;
  onToggleLargeMode: (enabled: boolean) => void;
  onClose: () => void;
  onOpenSupport: () => void;
  onUpdated?: (user: SafeUser) => void;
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
  largeMode,
  onToggleLargeMode,
  onClose,
  onOpenSupport,
  onLogout,
}: ProfileModalProps) {
  const [pushStatus, setPushStatus] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  const dept = DEPARTMENT_MAP[user.department];

  async function handleEnablePush() {
    setPushStatus(null);
    if (!("Notification" in window)) {
      setPushStatus(
        "Цей браузер не підтримує Push-сповіщення. На Android відкрийте сайт у Chrome, на iPhone — через «На екран Домой»."
      );
      return;
    }
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setPushStatus(
        "Щоб увімкнути сповіщення на iPhone, відкрийте додаток з іконки на робочому столі (через «На екран Домой»). На Android — відкрийте через Google Chrome."
      );
      return;
    }
    if (!vapidPublicKey) {
      setPushStatus(
        "Сповіщення ще не активовані адміністратором на сервері."
      );
      return;
    }

    if (Notification.permission === "denied") {
      setPushStatus(
        "Сповіщення заблоковані в налаштуваннях пристрою. На Android: Налаштування → Додатки → Канбан (або Chrome) → Сповіщення → Дозволити. Після цього перезавантажте додаток."
      );
      return;
    }

    try {
      const perm =
        Notification.permission === "granted"
          ? "granted"
          : await Notification.requestPermission();
      if (perm !== "granted") {
        setPushStatus(
          "Дозвіл на сповіщення не надано. На Android: Налаштування → Додатки → Канбан (або Chrome) → Сповіщення → Дозволити."
        );
        return;
      }

      // На Android WebAPK / Chrome гарантуємо, що Service Worker зареєстрований і не зависає
      let reg = await navigator.serviceWorker.getRegistration();
      if (!reg) {
        reg = await navigator.serviceWorker.register("/sw.js");
      }
      reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<ServiceWorkerRegistration>((_, reject) =>
          setTimeout(
            () => reject(new Error("Service Worker не встиг запуститись")),
            8000
          )
        ),
      ]);

      const appServerKey = urlBase64ToUint8Array(vapidPublicKey);
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey.buffer as ArrayBuffer,
        });
      }

      let res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      });

      // Якщо стара підписка невалідна — перестворюємо її начисто
      if (!res.ok) {
        await sub.unsubscribe().catch(() => {});
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey.buffer as ArrayBuffer,
        });
        res = await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(sub.toJSON()),
        });
      }

      if (res.ok) {
        setPushStatus("✅ Push-сповіщення на цьому пристрої увімкнено!");
      } else {
        setPushStatus("Не вдалося зберегти підписку на сервері. Спробуйте ще раз.");
      }
    } catch (err) {
      console.error(err);
      const detail = err instanceof Error ? err.message : "";
      // Якщо ключ змінився або стара підписка конфліктує — спробуємо перепідписатись
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        const oldSub = await reg?.pushManager.getSubscription();
        if (oldSub && reg) {
          await oldSub.unsubscribe();
          const appServerKey = urlBase64ToUint8Array(vapidPublicKey);
          const freshSub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: appServerKey.buffer as ArrayBuffer,
          });
          const res = await fetch("/api/push/subscribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(freshSub.toJSON()),
          });
          if (res.ok) {
            setPushStatus("✅ Push-сповіщення на цьому пристрої увімкнено!");
            return;
          }
        }
      } catch {
        // ignore retry error
      }
      setPushStatus(
        detail
          ? `Помилка підключення сповіщень: ${detail}`
          : "Помилка підключення сповіщень. Перевірте, що сповіщення дозволені для Chrome/Канбан у налаштуваннях пристрою."
      );
    }
  }

  async function handleTestNotification() {
    setFeedback(null);
    setTesting(true);
    try {
      const res = await fetch("/api/push/subscribe", { method: "PUT" });
      const data = await res.json();
      if (res.ok) {
        if (data.pushSent > 0) {
          setFeedback(
            `Тестове сповіщення надіслано (${data.pushSent} пристр.)! Якщо iPhone відкритий — згорніть додаток, щоб побачити банер.`
          );
        } else if (!data.vapidConfigured) {
          setFeedback("Сповіщення ще не активовані на сервері.");
        } else if (data.lastError) {
          setFeedback(`Помилка доставки: ${data.lastError}`);
        } else if (data.subscriptionsFound === 0) {
          setFeedback(
            "Цей акаунт ще не підписаний на Push. Натисніть «Увімкнути на цьому пристрої» під цим акаунтом."
          );
        } else {
          setFeedback("Не вдалося доставити сповіщення. Спробуйте ще раз.");
        }
      }
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/30 backdrop-blur-md p-0 sm:p-4">
      <div className="w-full sm:max-w-md glass-modal rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200/70">
          <div>
            <h2 className="text-lg font-bold text-zinc-900">{user.full_name}</h2>
            <p className="text-xs text-zinc-500">
              {dept?.name ?? user.department}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-zinc-400 hover:text-zinc-700 hover:bg-white/70"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Large / Easy mode toggle */}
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
                  Зручніше читати й натискати на екрані пристрою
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
          <div className="p-4 rounded-2xl bg-blue-50/75 border border-blue-200/80 space-y-2.5">
            <div className="flex items-center gap-2 font-semibold text-sm text-zinc-900">
              <Bell className="w-4 h-4 text-blue-600" />
              Сповіщення на пристрій
            </div>
            <p className="text-xs text-zinc-600">
              Отримуйте миттєві повідомлення на екран пристрою, коли колега
              призначає вам задачу.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleEnablePush}
                className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition"
              >
                Увімкнути на цьому пристрої
              </button>
              <button
                type="button"
                disabled={testing}
                onClick={handleTestNotification}
                className="px-3.5 py-2 rounded-xl bg-white border border-blue-200 text-blue-700 hover:bg-blue-50 text-xs font-medium transition disabled:opacity-60"
              >
                {testing ? "Надсилання..." : "Тест сповіщення"}
              </button>
            </div>
            {pushStatus && (
              <div className="text-xs text-zinc-700 bg-white/85 p-2.5 rounded-xl">
                {pushStatus}
              </div>
            )}
            {feedback && (
              <div className="p-2.5 rounded-xl bg-white/85 text-xs text-zinc-800 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                {feedback}
              </div>
            )}
          </div>

          {/* Tech Support shortcut */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSupport();
            }}
            className="w-full p-3.5 rounded-2xl bg-white/80 hover:bg-white border border-zinc-200/80 flex items-center justify-between gap-3 text-left transition"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-zinc-900 text-white flex items-center justify-center shrink-0">
                <LifeBuoy className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-zinc-900">
                  Технічна підтримка
                </div>
                <div className="text-[11px] text-zinc-500">
                  Повідомити про проблему або ідею голосом чи текстом
                </div>
              </div>
            </div>
          </button>

          <div className="pt-2 border-t border-zinc-200/70">
            <button
              type="button"
              onClick={onLogout}
              className="w-full py-2.5 rounded-2xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-sm font-medium flex items-center justify-center gap-2 transition"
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
