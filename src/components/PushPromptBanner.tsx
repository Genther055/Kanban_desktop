"use client";

import React, { useEffect, useState } from "react";
import { Bell, X } from "lucide-react";

interface PushPromptBannerProps {
  vapidPublicKey: string | null;
  onEnabled: (msg: string) => void;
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

async function subscribeBrowserToPush(vapidPublicKey: string): Promise<boolean> {
  let reg = await navigator.serviceWorker.getRegistration();
  if (!reg) {
    reg = await navigator.serviceWorker.register("/sw.js");
  }
  reg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<ServiceWorkerRegistration>((_, reject) =>
      setTimeout(() => reject(new Error("SW timeout")), 8000)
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
  return res.ok;
}

export function PushPromptBanner({
  vapidPublicKey,
  onEnabled,
}: PushPromptBannerProps) {
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !vapidPublicKey) return;
    if (
      !("Notification" in window) ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window)
    ) {
      return;
    }

    // Якщо дозвіл вже надано — тихо оновлюємо підписку на сервері, щоб пуші завжди доходили
    if (Notification.permission === "granted") {
      subscribeBrowserToPush(vapidPublicKey).catch(() => {});
      return;
    }

    // Якщо користувач не заборонив назавжди — показуємо банер «Увімкнути сповіщення»
    if (Notification.permission === "default") {
      setVisible(true);
    }
  }, [vapidPublicKey]);

  if (!visible || !vapidPublicKey) return null;

  async function handleEnable() {
    if (!vapidPublicKey) return;
    setLoading(true);
    setError(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setError(
          "Дозвіл не надано. Ви зможете увімкнути сповіщення пізніше в профілі."
        );
        setLoading(false);
        return;
      }
      const ok = await subscribeBrowserToPush(vapidPublicKey);
      if (ok) {
        setVisible(false);
        onEnabled("Сповіщення на цьому пристрої увімкнено!");
      } else {
        setError("Не вдалося зберегти підписку, спробуйте ще раз.");
      }
    } catch {
      setError("Помилка підключення сповіщень.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-7xl w-full mx-auto px-3 sm:px-6 pt-3">
      <div className="glass-surface rounded-2xl px-3.5 py-3 flex flex-col gap-2 border border-blue-200/70">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Bell className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-semibold text-zinc-900">
                Увімкніть сповіщення про нові задачі
              </div>
              <div className="text-[11px] text-zinc-500">
                Одразу прийде повідомлення на екран, коли вам дадуть задачу
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={loading}
              onClick={handleEnable}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition disabled:opacity-60"
            >
              {loading ? "..." : "Увімкнути"}
            </button>
            <button
              type="button"
              onClick={() => setVisible(false)}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700"
              aria-label="Закрити"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        {error && <div className="text-xs text-rose-600">{error}</div>}
      </div>
    </div>
  );
}
