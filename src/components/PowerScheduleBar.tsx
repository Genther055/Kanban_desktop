"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Zap,
  ZapOff,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  BellRing,
  Pencil,
  AlertCircle,
} from "lucide-react";

type HourState = "on" | "off" | "first" | "second";

interface PowerDay {
  dateKey: string;
  dateLabel: string;
  hours: { hour: number; label: string; state: HourState }[];
  offRanges: string[];
}

interface PowerData {
  queue: string;
  address: string;
  lastUpdated: string | null;
  currentHour: number;
  currentStatus: "on" | "off" | "unknown";
  nextChangeTime: string | null;
  nextChangeMinutes: number | null;
  nextChangeType: "on" | "off" | null;
  nextEventKey: string | null;
  isStale?: boolean;
  isManualOverride?: boolean;
  manualOverrideText?: string | null;
  today: PowerDay | null;
  tomorrow: PowerDay | null;
}

interface PowerScheduleBarProps {
  isAdmin?: boolean;
  onAlert?: (message: string) => void;
}

function formatUntil(mins: number | null): string {
  if (mins === null) return "";
  if (mins < 60) return `через ${mins} хв`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `через ${h} г ${m} хв` : `через ${h} год`;
}

export function PowerScheduleBar({
  isAdmin = false,
  onAlert,
}: PowerScheduleBarProps = {}) {
  const [data, setData] = useState<PowerData | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [editingManual, setEditingManual] = useState(false);
  const [manualInput, setManualInput] = useState("");
  const [savingManual, setSavingManual] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/power?t=${Date.now()}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = (await res.json()) as PowerData;
      setData(json);

      const isQuietHours = json.currentHour >= 20 || json.currentHour < 8;
      if (
        !isQuietHours &&
        !json.isStale &&
        json.nextChangeMinutes !== null &&
        json.nextChangeMinutes <= 15 &&
        json.nextChangeMinutes >= 1 &&
        json.nextChangeTime &&
        json.nextEventKey
      ) {
        const seenKey = `kanban_power_toast_${json.nextEventKey}`;
        if (
          typeof window !== "undefined" &&
          localStorage.getItem(seenKey) !== "1"
        ) {
          localStorage.setItem(seenKey, "1");
          const msg =
            json.nextChangeType === "off"
              ? `⚡ Через ${json.nextChangeMinutes} хв вимкнення світла (о ${json.nextChangeTime})`
              : `💡 Через ${json.nextChangeMinutes} хв увімкнення світла (о ${json.nextChangeTime})`;
          onAlert?.(msg);
        }
      }
    } catch {
      // ignore
    }
  }, [onAlert]);

  useEffect(() => {
    load();
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        load();
      }
    }, 2 * 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  async function handleSaveManual(ranges: string) {
    setSavingManual(true);
    try {
      const res = await fetch("/api/power", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ranges }),
      });
      if (res.ok) {
        const json = (await res.json()) as PowerData;
        setData(json);
        setEditingManual(false);
        onAlert?.(
          ranges.trim()
            ? "Графік світла на сьогодні оновлено"
            : "Повернуто автоматичний графік з ВОЕ"
        );
      }
    } finally {
      setSavingManual(false);
    }
  }

  if (!data) return null;

  const isStale = Boolean(data.isStale || !data.today);
  const isOff = data.currentStatus === "off";
  const imminentChange =
    !isStale &&
    data.nextChangeMinutes !== null &&
    data.nextChangeMinutes <= 15 &&
    data.nextChangeMinutes >= 1;
  const soonOff =
    !isStale &&
    !isOff &&
    data.nextChangeMinutes !== null &&
    data.nextChangeMinutes <= 45;

  const badgeTone = isStale
    ? "bg-zinc-200 text-zinc-700 border-zinc-300"
    : isOff
      ? imminentChange
        ? "bg-emerald-100 text-emerald-900 border-emerald-400"
        : "bg-orange-100 text-orange-800 border-orange-300"
      : soonOff
        ? "bg-amber-100 text-amber-950 border-amber-400"
        : "bg-emerald-100 text-emerald-800 border-emerald-300";

  const statusText = isStale
    ? "Графік на сьогодні ще не надійшов з ВОЕ"
    : imminentChange && data.nextChangeTime
      ? isOff
        ? `Увімкнення через ${data.nextChangeMinutes} хв (о ${data.nextChangeTime})`
        : `Вимкнення через ${data.nextChangeMinutes} хв (о ${data.nextChangeTime})`
      : isOff
        ? data.nextChangeTime
          ? `Немає · до ${data.nextChangeTime} (${formatUntil(data.nextChangeMinutes)})`
          : "Світла немає за графіком"
        : data.nextChangeTime
          ? `Є · до ${data.nextChangeTime} (${formatUntil(data.nextChangeMinutes)})`
          : "Світло є до кінця доби";

  return (
    <div
      data-tour="power-bar"
      className="max-w-7xl w-full mx-auto px-3 sm:px-6 pt-2.5"
    >
      <div
        className={`glass-surface rounded-2xl overflow-hidden transition ${
          imminentChange
            ? isOff
              ? "ring-2 ring-emerald-400 bg-emerald-50"
              : "ring-2 ring-amber-400 bg-amber-50"
            : ""
        }`}
      >
        {/* Compact clickable bar */}
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="w-full px-3.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-white/50 transition"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${badgeTone}`}
            >
              {isStale ? (
                <AlertCircle className="w-3 h-3" />
              ) : imminentChange ? (
                <BellRing className="w-3 h-3 animate-pulse" />
              ) : isOff ? (
                <ZapOff className="w-3 h-3" />
              ) : (
                <Zap className="w-3 h-3" />
              )}
              Черга {data.queue}
            </span>
            <span
              className={`text-xs truncate ${
                imminentChange
                  ? isOff
                    ? "font-bold text-emerald-900"
                    : "font-bold text-amber-950"
                  : isStale
                    ? "font-medium text-zinc-600"
                    : "font-medium text-zinc-800"
              }`}
            >
              {statusText}
            </span>
          </div>

          <span className="text-zinc-500 shrink-0">
            {expanded ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </span>
        </button>

        {/* Expanded 24h schedule */}
        {expanded && (
          <div className="px-3.5 pb-3.5 pt-2 border-t border-zinc-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-zinc-700">
                {data.today ? (
                  <>
                    <span className="font-semibold text-zinc-900 capitalize">
                      {data.today.dateLabel}:
                    </span>{" "}
                    {data.today.offRanges.length > 0 ? (
                      <span>
                        відключення{" "}
                        <strong className="text-orange-700">
                          {data.today.offRanges.join(", ")}
                        </strong>
                      </span>
                    ) : (
                      <span className="text-emerald-700 font-medium">
                        відключень не заплановано
                      </span>
                    )}
                    {data.isManualOverride && (
                      <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-medium">
                        вказано адміном
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-zinc-600">
                    Зовнішнє джерело Вінницяобленерго ще не опублікувало графік
                    на сьогодні.
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setManualInput(
                        data.manualOverrideText ||
                          data.today?.offRanges.join(", ") ||
                          ""
                      );
                      setEditingManual((v) => !v);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:text-blue-900"
                  >
                    <Pencil className="w-3 h-3" />
                    Вказати години
                  </button>
                )}

                <a
                  href="https://disconnection.voe.com.ua/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-600 hover:text-zinc-900"
                >
                  Сайт ВОЕ
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            {/* Admin quick manual override input */}
            {isAdmin && editingManual && (
              <div className="p-2.5 rounded-xl bg-white border border-zinc-200 space-y-2">
                <div className="text-[11px] text-zinc-600">
                  Введіть години відключень на сьогодні (наприклад:{" "}
                  <b>08:00-12:00, 16:00-20:00</b> або <b>без відключень</b>):
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="text"
                    value={manualInput}
                    onChange={(e) => setManualInput(e.target.value)}
                    placeholder="08:00-12:00, 16:00-20:00"
                    className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg border border-zinc-300 text-xs text-zinc-900 focus:outline-none focus:border-zinc-900"
                  />
                  <button
                    type="button"
                    disabled={savingManual}
                    onClick={() => handleSaveManual(manualInput)}
                    className="px-3 py-1.5 rounded-lg bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 disabled:opacity-50"
                  >
                    Зберегти
                  </button>
                  {data.isManualOverride && (
                    <button
                      type="button"
                      disabled={savingManual}
                      onClick={() => handleSaveManual("")}
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-100 text-zinc-700 text-xs font-medium hover:bg-zinc-200 disabled:opacity-50"
                    >
                      Авто (ВОЕ)
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* 24-hour visual grid */}
            {data.today && (
              <div className="grid grid-cols-6 sm:grid-cols-12 gap-1">
                {data.today.hours.map((slot) => {
                  const isCurrent = slot.hour === data.currentHour;
                  const isPast = slot.hour < data.currentHour;
                  let bg = "bg-white text-zinc-700 border-zinc-300";
                  if (slot.state === "off") {
                    bg = isPast
                      ? "bg-orange-500 text-white border-orange-500"
                      : "bg-amber-400 text-zinc-900 border-amber-500";
                  } else if (
                    slot.state === "first" ||
                    slot.state === "second"
                  ) {
                    bg = "bg-amber-200 text-amber-950 border-amber-400";
                  }

                  return (
                    <div
                      key={slot.hour}
                      title={`${slot.label}: ${
                        slot.state === "on"
                          ? "Світло є"
                          : slot.state === "off"
                            ? "Відключення"
                            : "Часткове (30 хв)"
                      }`}
                      className={`rounded-lg border py-1 text-center text-[10px] font-semibold transition ${bg} ${
                        isCurrent ? "ring-2 ring-zinc-900 ring-offset-1" : ""
                      }`}
                    >
                      {String(slot.hour).padStart(2, "0")}
                    </div>
                  );
                })}
              </div>
            )}

            {data.tomorrow && (
              <div className="text-[11px] text-zinc-700 bg-white rounded-xl px-3 py-2 border border-zinc-200">
                <span className="font-semibold text-zinc-900 capitalize">
                  Завтра ({data.tomorrow.dateLabel}):
                </span>{" "}
                {data.tomorrow.offRanges.length > 0
                  ? data.tomorrow.offRanges.join(", ")
                  : "відключень не заплановано"}
              </div>
            )}

            {data.today && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-500">
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-white border border-zinc-300" />
                    Світло є
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" />
                    Заплановано
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-orange-500" />
                    Застосовано
                  </span>
                </div>
                {data.lastUpdated && !data.isManualOverride && (
                  <span>
                    Оновлено:{" "}
                    {new Date(data.lastUpdated).toLocaleTimeString("uk-UA", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
