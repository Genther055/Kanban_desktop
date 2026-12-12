"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import {
  Download,
  Share,
  Smartphone,
  Printer,
  ArrowLeft,
  CheckCircle2,
  QrCode,
  ExternalLink,
  Copy,
  Check,
} from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export default function InstallPage() {
  const [installUrl, setInstallUrl] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [platform, setPlatform] = useState<"ios" | "android" | "desktop">(
    "desktop"
  );
  const [isStandalone, setIsStandalone] = useState(false);
  const [installedNow, setInstalledNow] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // Реєструємо Service Worker, щоб Android Chrome дозволив миттєве встановлення
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    const url = `${window.location.origin}/install`;
    setInstallUrl(url);

    QRCode.toDataURL(url, {
      width: 512,
      margin: 2,
      color: {
        dark: "#18181b",
        light: "#ffffff",
      },
    })
      .then((dataUrl) => setQrDataUrl(dataUrl))
      .catch(() => {});

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone ===
        true;
    setIsStandalone(standalone);

    const ua = window.navigator.userAgent.toLowerCase();
    if (/iphone|ipad|ipod/.test(ua)) {
      setPlatform("ios");
    } else if (/android/.test(ua)) {
      setPlatform("android");
    } else {
      setPlatform("desktop");
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalledNow(true);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function handleAndroidInstall() {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setInstalledNow(true);
    }
    setDeferredPrompt(null);
  }

  async function handleCopyLink() {
    if (!installUrl) return;
    try {
      await navigator.clipboard.writeText(installUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  }

  return (
    <div className="min-h-screen py-6 px-4 flex flex-col items-center">
      {/* Top nav (hidden when printing poster) */}
      <div className="w-full max-w-2xl flex items-center justify-between mb-4 print:hidden">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full glass-surface text-xs font-medium text-zinc-700 hover:bg-white/85 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          На дошку
        </Link>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full glass-surface text-xs font-medium text-zinc-700 hover:bg-white/85 transition"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                Скопійовано
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Посилання
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium transition shadow-sm"
          >
            <Printer className="w-3.5 h-3.5" />
            Роздрукувати QR
          </button>
        </div>
      </div>

      {/* Main Card */}
      <div className="w-full max-w-2xl glass-modal rounded-3xl p-6 sm:p-8 space-y-6 print:shadow-none print:border-0 print:bg-white">
        {/* Title */}
        <div className="text-center space-y-2">
          <div className="w-16 h-16 mx-auto rounded-2xl overflow-hidden shadow-md border border-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/icon-192.png"
              alt="Канбан Команди"
              className="w-full h-full object-cover"
            />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
            Додаток «Канбан Команди»
          </h1>
          <p className="text-sm text-zinc-500">
            Для Android та iPhone · Працює онлайн з Push-сповіщеннями
          </p>
        </div>

        {/* Already Installed State */}
        {(isStandalone || installedNow) && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-center space-y-3 print:hidden">
            <div className="inline-flex items-center gap-2 font-semibold text-sm">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              Додаток встановлено на ваш телефон!
            </div>
            <div>
              <Link
                href="/"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
              >
                Відкрити робочу дошку
                <ExternalLink className="w-4 h-4" />
              </Link>
            </div>
          </div>
        )}

        {/* Direct Android 1-tap install button */}
        {!isStandalone && !installedNow && deferredPrompt && (
          <div className="p-4 rounded-2xl bg-zinc-900 text-white text-center space-y-3 print:hidden">
            <div className="text-sm font-medium">
              Натисніть кнопку нижче, щоб встановити додаток на телефон:
            </div>
            <button
              type="button"
              onClick={handleAndroidInstall}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-white text-zinc-900 hover:bg-zinc-100 font-semibold text-base shadow-lg transition"
            >
              <Download className="w-5 h-5" />
              Встановити додаток «Канбан»
            </button>
          </div>
        )}

        {/* Platform-specific mobile instructions */}
        {!isStandalone && !installedNow && platform === "ios" && (
          <div className="p-4 rounded-2xl bg-white/80 border border-zinc-200 space-y-2.5 print:hidden">
            <div className="font-semibold text-sm text-zinc-900 flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-zinc-700" />
              Як встановити на iPhone (Safari):
            </div>
            <ol className="text-sm text-zinc-700 space-y-1.5 list-decimal list-inside">
              <li>
                Відкрийте цю сторінку в <b>Safari</b> (не всередині Telegram).
              </li>
              <li>
                Натисніть кнопку <b className="inline-flex items-center gap-1"><Share className="w-3.5 h-3.5 text-blue-600" /> Поділитися</b> внизу екрана.
              </li>
              <li>
                Оберіть <b>«На екран Домой»</b> → <b>«Додати»</b>.
              </li>
            </ol>
            <div className="pt-2">
              <Link
                href="/"
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-zinc-900 text-white text-sm font-medium"
              >
                Відкрити дошку зараз
              </Link>
            </div>
          </div>
        )}

        {!isStandalone && !installedNow && platform === "android" && !deferredPrompt && (
          <div className="p-4 rounded-2xl bg-white/80 border border-zinc-200 space-y-2.5 print:hidden">
            <div className="font-semibold text-sm text-zinc-900 flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-zinc-700" />
              Як встановити на Android (Chrome):
            </div>
            <ol className="text-sm text-zinc-700 space-y-1.5 list-decimal list-inside">
              <li>
                Натисніть меню <b>⋮</b> (три крапки) у правому верхньому кутку
                Chrome.
              </li>
              <li>
                Оберіть <b>«Встановити додаток»</b> або{" "}
                <b>«Додати на головний екран»</b>.
              </li>
            </ol>
            <div className="pt-2">
              <Link
                href="/"
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-zinc-900 text-white text-sm font-medium"
              >
                Відкрити дошку зараз
              </Link>
            </div>
          </div>
        )}

        {/* QR Code Poster Section */}
        <div className="flex flex-col items-center text-center p-5 rounded-3xl bg-white/90 border border-zinc-200/80 space-y-4">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 uppercase tracking-wider">
            <QrCode className="w-4 h-4" />
            Наведіть камеру телефону
          </div>

          {qrDataUrl ? (
            <div className="p-3 bg-white rounded-2xl border border-zinc-200 shadow-xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrDataUrl}
                alt="QR-код для встановлення додатку Канбан"
                className="w-56 h-56 sm:w-64 sm:h-64"
              />
            </div>
          ) : (
            <div className="w-56 h-56 rounded-2xl bg-zinc-100 animate-pulse" />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full text-left text-xs text-zinc-600 pt-2">
            <div className="p-3 rounded-2xl bg-zinc-50 border border-zinc-200/70 space-y-1">
              <div className="font-bold text-zinc-900">🤖 Android (Chrome)</div>
              <div>1. Відскануйте QR-код камерою</div>
              <div>2. Натисніть «Встановити додаток»</div>
              <div>3. Введіть своє ПІБ та 3-значний код</div>
            </div>
            <div className="p-3 rounded-2xl bg-zinc-50 border border-zinc-200/70 space-y-1">
              <div className="font-bold text-zinc-900">🍎 iPhone (Safari)</div>
              <div>1. Відскануйте QR-код камерою</div>
              <div>2. Поділитися (↑) → «На екран Домой»</div>
              <div>3. Введіть своє ПІБ та 3-значний код</div>
            </div>
          </div>

          {installUrl && (
            <div className="text-[11px] font-mono text-zinc-400 break-all">
              {installUrl}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
