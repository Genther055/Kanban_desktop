"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import {
  Download,
  Share,
  Printer,
  ArrowLeft,
  CheckCircle2,
  QrCode,
  ExternalLink,
  Copy,
  Check,
  PlusSquare,
  ArrowDown,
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
  const [showQrOnMobile, setShowQrOnMobile] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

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

  const isMobile = platform === "ios" || platform === "android";

  return (
    <div className="min-h-screen py-6 px-4 flex flex-col items-center justify-between">
      {/* Top nav (hidden when printing) */}
      <div className="w-full max-w-xl flex items-center justify-between mb-4 print:hidden">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full glass-surface text-xs font-medium text-zinc-700 hover:bg-white/85 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          На дошку
        </Link>

        <div className="flex items-center gap-1.5">
          {isMobile && (
            <button
              type="button"
              onClick={() => setShowQrOnMobile((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full glass-surface text-xs font-medium text-zinc-700"
            >
              <QrCode className="w-3.5 h-3.5" />
              {showQrOnMobile ? "Сховати QR" : "QR"}
            </button>
          )}
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full glass-surface text-xs font-medium text-zinc-700 hover:bg-white/85 transition"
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
          {!isMobile && (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium transition shadow-sm"
            >
              <Printer className="w-3.5 h-3.5" />
              Роздрукувати QR
            </button>
          )}
        </div>
      </div>

      {/* Main Card */}
      <div className="w-full max-w-xl glass-modal rounded-3xl p-6 sm:p-8 space-y-6 my-auto print:shadow-none print:border-0 print:bg-white">
        {/* App Header */}
        <div className="text-center space-y-2.5">
          <div className="w-20 h-20 mx-auto rounded-[22px] overflow-hidden shadow-lg border-2 border-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/icon-192.png"
              alt="Канбан Команди"
              className="w-full h-full object-cover"
            />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
            Канбан Команди
          </h1>
          <p className="text-sm text-zinc-500">
            Робочий додаток для команди · iPhone та Android
          </p>
        </div>

        {/* Already Installed */}
        {(isStandalone || installedNow) && (
          <div className="p-5 rounded-2xl bg-emerald-50/90 border border-emerald-200 text-emerald-900 text-center space-y-3 print:hidden">
            <div className="inline-flex items-center gap-2 font-semibold text-base">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              Додаток вже на вашому пристрої!
            </div>
            <div>
              <Link
                href="/"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm"
              >
                Відкрити дошку
                <ExternalLink className="w-4 h-4" />
              </Link>
            </div>
          </div>
        )}

        {/* ANDROID: 1-tap giant install button */}
        {!isStandalone && !installedNow && platform === "android" && (
          <div className="space-y-3 text-center print:hidden">
            {deferredPrompt ? (
              <button
                type="button"
                onClick={handleAndroidInstall}
                className="w-full inline-flex items-center justify-center gap-2.5 px-6 py-4 rounded-2xl bg-zinc-900 hover:bg-zinc-800 active:scale-[0.98] text-white font-semibold text-base shadow-xl shadow-zinc-900/20 transition"
              >
                <Download className="w-5 h-5" />
                Встановити додаток на пристрій
              </button>
            ) : (
              <div className="p-4 rounded-2xl bg-white/80 border border-white text-left space-y-2 text-sm text-zinc-700">
                <div className="font-semibold text-zinc-900">
                  Як додати на екран Android:
                </div>
                <div>
                  1. Натисніть <b>⋮</b> (три крапки) зверху справа в Chrome
                </div>
                <div>
                  2. Оберіть <b>«Встановити додаток»</b>
                </div>
              </div>
            )}
            <Link
              href="/"
              className="inline-block text-xs font-medium text-zinc-500 hover:text-zinc-900 pt-1"
            >
              Або відкрити одразу в браузері →
            </Link>
          </div>
        )}

        {/* IPHONE: Ultra-clean 2-step visual guide */}
        {!isStandalone && !installedNow && platform === "ios" && (
          <div className="space-y-3 print:hidden">
            <div className="p-4 rounded-2xl bg-white/85 border border-white space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-500/12 text-blue-600 flex items-center justify-center shrink-0">
                  <Share className="w-5 h-5" />
                </div>
                <div className="text-sm text-zinc-800">
                  <b>1.</b> Натисніть <b>«Поділитися»</b> внизу екрана Safari
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-zinc-900/8 text-zinc-800 flex items-center justify-center shrink-0">
                  <PlusSquare className="w-5 h-5" />
                </div>
                <div className="text-sm text-zinc-800">
                  <b>2.</b> Оберіть <b>«На екран Домой»</b> → <b>«Додати»</b>
                </div>
              </div>
            </div>

            <div className="text-center">
              <Link
                href="/"
                className="inline-block text-xs font-medium text-zinc-500 hover:text-zinc-900"
              >
                Відкрити без встановлення →
              </Link>
            </div>
          </div>
        )}

        {/* QR Code Poster (shown on Desktop or when toggled on Mobile) */}
        {(!isMobile || showQrOnMobile) && (
          <div className="flex flex-col items-center text-center p-5 rounded-3xl bg-white/90 border border-zinc-200/70 space-y-4">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-500 uppercase tracking-wider">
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full text-left text-xs text-zinc-600 pt-1">
              <div className="p-3 rounded-2xl bg-zinc-50 border border-zinc-200/60 space-y-1">
                <div className="font-bold text-zinc-900">🤖 Android</div>
                <div>1. Скануйте QR-код камерою</div>
                <div>2. Натисніть «Встановити додаток»</div>
                <div>3. Оберіть ПІБ і введіть 3 цифри</div>
              </div>
              <div className="p-3 rounded-2xl bg-zinc-50 border border-zinc-200/60 space-y-1">
                <div className="font-bold text-zinc-900">🍎 iPhone</div>
                <div>1. Скануйте QR-код камерою</div>
                <div>2. Поділитися (↑) → «На екран Домой»</div>
                <div>3. Оберіть ПІБ і введіть 3 цифри</div>
              </div>
            </div>

            {installUrl && (
              <div className="text-[11px] font-mono text-zinc-400 break-all">
                {installUrl}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Animated arrow pointing straight down at iOS Safari Share button */}
      {!isStandalone && !installedNow && platform === "ios" && !showQrOnMobile ? (
        <div className="mt-6 flex flex-col items-center text-blue-600 animate-bounce print:hidden">
          <span className="text-xs font-semibold mb-1">
            Натисніть «Поділитися» тут внизу
          </span>
          <ArrowDown className="w-5 h-5" />
        </div>
      ) : (
        <div className="h-4" />
      )}
    </div>
  );
}
