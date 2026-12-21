import { db } from "./db";

const VOE_JSON_URLS = [
  "https://raw.githubusercontent.com/vn-progr/gpv-voe-vinnytsia/main/data/Vinnytsiaoblenerho.json",
  "https://raw.githubusercontent.com/olnet93/gpv-voe-vinnytsia/main/data/Vinnytsiaoblenerho.json",
];
const DEFAULT_QUEUE = "GPV6.2";

export type HourState = "on" | "off" | "first" | "second";

export interface PowerDaySchedule {
  dateKey: string;
  dateLabel: string;
  hours: { hour: number; label: string; state: HourState }[];
  offRanges: string[];
}

export interface PowerScheduleResponse {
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
  today: PowerDaySchedule | null;
  tomorrow: PowerDaySchedule | null;
}

export function getKyivDateParts(date: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  dateStr: string;
} {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Kyiv",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const get = (t: string) =>
    Number(parts.find((p) => p.type === t)?.value ?? "0");
  const year = get("year");
  const month = get("month");
  const day = get("day");
  const hour = get("hour") === 24 ? 0 : get("hour");
  const minute = get("minute");
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    year,
    month,
    day,
    hour,
    minute,
    dateStr: `${year}-${pad(month)}-${pad(day)}`,
  };
}

function mapRawState(raw: string | undefined): HourState {
  const v = (raw || "").trim().toLowerCase();
  if (
    v === "no" ||
    v === "off" ||
    v === "maybe" ||
    v === "mno" ||
    v === "possible" ||
    v === "planned" ||
    v === "disconnection"
  ) {
    return "off";
  }
  if (v === "first" || v === "mfirst") return "first"; // немає перші 30 хв
  if (v === "second" || v === "msecond") return "second"; // немає другі 30 хв
  return "on";
}

function buildOffRanges(
  hours: { hour: number; state: HourState }[]
): string[] {
  const pad = (n: number) => String(n).padStart(2, "0");
  const slots: boolean[] = [];
  for (const h of hours) {
    if (h.state === "off") {
      slots.push(true, true);
    } else if (h.state === "first") {
      slots.push(true, false);
    } else if (h.state === "second") {
      slots.push(false, true);
    } else {
      slots.push(false, false);
    }
  }

  const fmtSlot = (idx: number) => {
    const h = Math.floor(idx / 2);
    const m = idx % 2 === 0 ? "00" : "30";
    return `${pad(h)}:${m}`;
  };

  const ranges: string[] = [];
  let start: number | null = null;
  for (let i = 0; i <= slots.length; i++) {
    const isOff = i < slots.length ? slots[i] : false;
    if (isOff && start === null) {
      start = i;
    } else if (!isOff && start !== null) {
      ranges.push(`${fmtSlot(start)}–${fmtSlot(i)}`);
      start = null;
    }
  }
  return ranges;
}

/**
 * Розбирає ручний графік від адміністратора, напр. "08:00-12:00, 16:30-20:00" або "нет" / "немає" (якщо світло є весь день — "є").
 */
function buildManualDaySchedule(
  date: Date,
  dateKey: string,
  rangesText: string
): PowerDaySchedule {
  const slots = new Array<boolean>(48).fill(false);
  const normalized = rangesText.trim().toLowerCase();

  // Якщо адмін написав "без відключень" / "світло є" / "0" — усі слоти залишаються увімкненими
  const noOutagesWords = ["без відключень", "немає відключень", "світло є", "нема"];
  if (!noOutagesWords.some((w) => normalized === w)) {
    const regex = /(\d{1,2})(?::(\d{2}))?\s*[-–—]\s*(\d{1,2})(?::(\d{2}))?/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(rangesText)) !== null) {
      const h1 = Math.min(24, Math.max(0, Number(match[1])));
      const m1 = match[2] === "30" ? 1 : 0;
      const h2 = Math.min(24, Math.max(0, Number(match[3])));
      const m2 = match[4] === "30" ? 1 : 0;
      const startSlot = Math.min(48, h1 * 2 + m1);
      const endSlot = Math.min(48, h2 * 2 + m2);
      for (let s = startSlot; s < endSlot; s++) {
        slots[s] = true;
      }
    }
  }

  const pad = (n: number) => String(n).padStart(2, "0");
  const hours = Array.from({ length: 24 }, (_, hour) => {
    const firstHalf = slots[hour * 2];
    const secondHalf = slots[hour * 2 + 1];
    const state: HourState =
      firstHalf && secondHalf
        ? "off"
        : firstHalf
          ? "first"
          : secondHalf
            ? "second"
            : "on";
    return {
      hour,
      label: `${pad(hour)}-${pad(hour + 1)}`,
      state,
    };
  });

  const dateLabel = date.toLocaleDateString("uk-UA", {
    timeZone: "Europe/Kyiv",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
  });

  return {
    dateKey,
    dateLabel,
    hours,
    offRanges: buildOffRanges(hours),
  };
}

interface ParsedFeed {
  lastUpdated: string | null;
  dayEntries: PowerDaySchedule[];
}

async function fetchSingleFeed(url: string): Promise<ParsedFeed | null> {
  try {
    const bust = Math.floor(Date.now() / 60_000);
    const res = await fetch(`${url}?t=${bust}`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;

    const raw = await res.json();
    const factData: Record<
      string,
      Record<string, Record<string, string>>
    > = raw?.fact?.data || {};

    const dayEntries = Object.entries(factData)
      .map(([ts, queues]) => {
        const numTs = Number(ts);
        if (!Number.isFinite(numTs) || numTs <= 0) return null;
        // Нормалізуємо timestamp (інколи північ за Києвом, інколи UTC)
        const d = new Date((numTs + 3 * 3600) * 1000);
        const kp = getKyivDateParts(new Date(numTs * 1000));
        const qData =
          queues[DEFAULT_QUEUE] ||
          queues["6.2"] ||
          queues["gpv6.2"] ||
          null;
        if (!qData) return null;

        const pad = (n: number) => String(n).padStart(2, "0");
        const hours = Array.from({ length: 24 }, (_, hour) => ({
          hour,
          label: `${pad(hour)}-${pad(hour + 1)}`,
          state: mapRawState(qData[String(hour + 1)] ?? qData[String(hour)]),
        }));

        const labelDate = new Date(numTs * 1000);
        void d;
        const dateLabel = labelDate.toLocaleDateString("uk-UA", {
          timeZone: "Europe/Kyiv",
          weekday: "short",
          day: "2-digit",
          month: "2-digit",
        });

        return {
          dateKey: kp.dateStr,
          dateLabel,
          hours,
          offRanges: buildOffRanges(hours),
        } as PowerDaySchedule;
      })
      .filter((x): x is PowerDaySchedule => x !== null)
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey));

    return {
      lastUpdated: raw?.lastUpdated || raw?.fact?.update || null,
      dayEntries,
    };
  } catch {
    return null;
  }
}

export async function fetchPowerSchedule(): Promise<PowerScheduleResponse | null> {
  const now = new Date();
  const kyivNow = getKyivDateParts(now);

  // Перевіряємо ручне перевизначення адміністратора на сьогодні, а паралельно опитуємо джерела ВОЕ
  const [manualText, ...feeds] = await Promise.all([
    db.getPowerManualOverride(kyivNow.dateStr).catch(() => null),
    ...VOE_JSON_URLS.map((u) => fetchSingleFeed(u)),
  ]);

  const validFeeds = feeds.filter((f): f is ParsedFeed => f !== null);

  // Шукаємо джерело, яке реально містить сьогоднішню дату за Києвом
  const feedWithToday =
    validFeeds.find((f) =>
      f.dayEntries.some((d) => d.dateKey === kyivNow.dateStr)
    ) ||
    validFeeds[0] ||
    null;

  let today: PowerDaySchedule | null =
    feedWithToday?.dayEntries.find((d) => d.dateKey === kyivNow.dateStr) ||
    null;
  const tomorrow: PowerDaySchedule | null =
    feedWithToday?.dayEntries.find((d) => d.dateKey > kyivNow.dateStr) || null;

  let isManualOverride = false;
  if (manualText) {
    today = buildManualDaySchedule(now, kyivNow.dateStr, manualText);
    isManualOverride = true;
  }

  // Якщо ні автоматичне джерело, ні ручний ввід не мають даних саме на сьогодні — не підставляємо стару дату!
  const isStale = !today;

  let currentStatus: "on" | "off" | "unknown" = isStale ? "unknown" : "on";
  let nextChangeTime: string | null = null;
  let nextChangeMinutes: number | null = null;
  let nextChangeType: "on" | "off" | null = null;
  let nextEventKey: string | null = null;

  if (today) {
    const curSlot = kyivNow.hour * 2 + (kyivNow.minute >= 30 ? 1 : 0);
    const allSlots: boolean[] = [];
    for (const h of today.hours) {
      if (h.state === "off") allSlots.push(true, true);
      else if (h.state === "first") allSlots.push(true, false);
      else if (h.state === "second") allSlots.push(false, true);
      else allSlots.push(false, false);
    }
    if (tomorrow) {
      for (const h of tomorrow.hours) {
        if (h.state === "off") allSlots.push(true, true);
        else if (h.state === "first") allSlots.push(true, false);
        else if (h.state === "second") allSlots.push(false, true);
        else allSlots.push(false, false);
      }
    }

    const isOffNow = allSlots[curSlot] ?? false;
    currentStatus = isOffNow ? "off" : "on";

    for (let i = curSlot + 1; i < allSlots.length; i++) {
      if (allSlots[i] !== isOffNow) {
        const targetHour = Math.floor((i % 48) / 2);
        const targetMin = i % 2 === 0 ? 0 : 30;
        const pad = (n: number) => String(n).padStart(2, "0");
        nextChangeTime = `${pad(targetHour)}:${pad(targetMin)}`;
        const nowTotalMin = kyivNow.hour * 60 + kyivNow.minute;
        const targetTotalMin = i * 30;
        nextChangeMinutes = Math.max(0, targetTotalMin - nowTotalMin);
        nextChangeType = isOffNow ? "on" : "off";
        const eventDateKey =
          i >= 48 && tomorrow ? tomorrow.dateKey : today.dateKey;
        nextEventKey = `${eventDateKey}_${nextChangeTime}_${nextChangeType}`;
        break;
      }
    }
  }

  return {
    queue: "6.2",
    address: "Вінниця, вул. 600-Річчя, 3Г",
    lastUpdated: feedWithToday?.lastUpdated || null,
    currentHour: kyivNow.hour,
    currentStatus,
    nextChangeTime,
    nextChangeMinutes,
    nextChangeType,
    nextEventKey,
    isStale,
    isManualOverride,
    manualOverrideText: manualText,
    today,
    tomorrow,
  };
}
