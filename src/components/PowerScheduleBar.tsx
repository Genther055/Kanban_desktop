"use client";

import React, { useEffect, useState } from "react";
import { Zap, ZapOff, ChevronDown, ChevronUp, ExternalLink } from "lucide-react";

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
  currentStatus: "on" | "off";
  nextChangeTime: string | null;
  nextChangeMinutes: number | null;
  today: PowerDay | null;
  tomorrow: PowerDay | null;
}

function formatUntil(mins: number | null): string {
  if (mins === null) return "";
  if (mins < 60) return `через ${mins} хв`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `через ${h} г ${m} хв` : `через ${h} год`;
}

export function PowerScheduleBar() {
  const [data, setData] = useState<PowerData | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch("/api/power");
        if (res.ok && active) {
          const json = (await res.json()) as PowerData;
          setData(json);
        }
      } catch {
        // ignore
      }
    }
    load();
    const interval = setInterval(load, 5 * 60_000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  if (!data || !data.today) return null;

  const isOff = data.currentStatus === "off";
  const soonOff =
    !isOff && data.nextChangeMinutes !== null && data.nextChangeMinutes <= 45;

  const badgeTone = isOff
    ? "bg-orange-500/15 text-orange-800 border-orange-300/60"
    : soonOff
      ? "bg-amber-500/15 text-amber-900 border-amber-300/60"
      : "bg-emerald-500/12 text-emerald-800 border-emerald-300/50";

  const statusText = isOff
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
      <div className="glass-surface rounded-2xl overflow-hidden">
        {/* Compact clickable bar */}
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="w-full px-3.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-white/40 transition"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${badgeTone}`}
            >
              {isOff ? (
                <ZapOff className="w-3 h-3" />
              ) : (
                <Zap className="w-3 h-3" />
              )}
              Черга {data.queue}
            </span>
            <span className="text-xs font-medium text-zinc-800 truncate">
              {statusText}
            </span>
          </div>

          <span className="text-zinc-400 shrink-0">
            {expanded ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </span>
        </button>

        {/* Expanded 24h schedule */}
        {expanded && (
          <div className="px-3.5 pb-3.5 pt-2 border-t border-white/60 space-y-3">
            {/* Readable intervals */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-zinc-600">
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
              </div>

              <a
                href="https://disconnection.voe.com.ua/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-zinc-900"
              >
                Вінницяобленерго
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            {/* 24-hour visual grid (matches voe.com.ua look) */}
            <div className="grid grid-cols-6 sm:grid-cols-12 gap-1">
              {data.today.hours.map((slot) => {
                const isCurrent = slot.hour === data.currentHour;
                const isPast = slot.hour < data.currentHour;
                let bg = "bg-white/85 text-zinc-600 border-zinc-200/80";
                if (slot.state === "off") {
                  bg = isPast
                    ? "bg-orange-500/80 text-white border-orange-500"
                    : "bg-amber-400/90 text-zinc-900 border-amber-400";
                } else if (slot.state === "first" || slot.state === "second") {
                  bg = "bg-amber-200 text-amber-950 border-amber-300";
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

            {/* Tomorrow preview if already published */}
            {data.tomorrow && (
              <div className="text-[11px] text-zinc-600 bg-white/65 rounded-xl px-3 py-2 border border-white">
                <span className="font-semibold text-zinc-800 capitalize">
                  Завтра ({data.tomorrow.dateLabel}):
                </span>{" "}
                {data.tomorrow.offRanges.length > 0
                  ? data.tomorrow.offRanges.join(", ")
                  : "відключень не заплановано"}
              </div>
            )}

            {/* Legend */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-400">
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
              {data.lastUpdated && (
                <span>
                  Оновлено:{" "}
                  {new Date(data.lastUpdated).toLocaleTimeString("uk-UA", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
