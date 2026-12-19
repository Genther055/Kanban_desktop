"use client";

import React, { useEffect, useState } from "react";
import { Download, Share, X, Smartphone } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "kanban_install_banner_dismissed";

export function InstallAppBanner() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isIos, setIsIos] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // Якщо вже відкрито як встановлений додаток — не показувати
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone ===
        true;
    if (isStandalone) return;

    if (localStorage.getItem(DISMISS_KEY) === "1") return;

    const ua = window.navigator.userAgent.toLowerCase();
    const ios = /iphone|ipad|ipod/.test(ua);
    setIsIos(ios);

    if (ios) {
      setHidden(false);
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setHidden(false);
    };

    const onInstalled = () => {
      setHidden(true);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (hidden) return null;

  async function handleInstallClick() {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setHidden(true);
      }
      setDeferredPrompt(null);
    } else if (isIos) {
      setShowIosGuide((v) => !v);
    }
  }

  function handleDismiss() {
    localStorage.setItem(DISMISS_KEY, "1");
    setHidden(true);
  }

  return (
    <div className="max-w-7xl w-full mx-auto px-3 sm:px-6 pt-3">
      <div className="glass-surface rounded-2xl px-3.5 py-2.5 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-zinc-900 text-white flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-zinc-900 truncate">
                Встановити як додаток на пристрій
              </div>
              <div className="text-[11px] text-zinc-500 truncate">
                Іконка на екрані + швидкий запуск без браузера
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleInstallClick}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium transition"
            >
              <Download className="w-3.5 h-3.5" />
              {isIos ? "Як додати" : "Встановити"}
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700"
              aria-label="Сховати"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {showIosGuide && isIos && (
          <div className="text-xs text-zinc-700 bg-white/75 rounded-xl p-2.5 border border-white flex items-center gap-2">
            <Share className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              У Safari натисніть внизу <b>«Поділитися»</b> (квадрат зі стрілкою
              вгору) → оберіть <b>«На екран Домой»</b> → <b>«Додати»</b>.
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
