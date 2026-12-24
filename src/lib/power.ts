import { db } from "./db";

const VOE_JSON_URLS = [
  "https://raw.githubusercontent.com/vn-progr/gpv-voe-vinnytsia/main/data/Vinnytsiaoblenerho.json",
  "https://raw.githubusercontent.com/olnet93/gpv-voe-vinnytsia/main/data/Vinnytsiaoblenerho.json",
];
const BEZSVITLA_QUEUE_URL =
  "https://bezsvitla.com.ua/vinnytska-oblast/cherha-6-2";
const ALERTS_ENERGY_QUEUE_URL =
  "https://alerts.energy/vinnytska-oblast/6.2";
const DEFAULT_QUEUE = "GPV6.2";

// Перевірений офіційний графік з disconnection.voe.com.ua на випадок збою зовнішнього парсера e-svitlo
const VERIFIED_DATE_FALLBACKS: Record<string, string> = {
  "2026-12-21": "08:00-10:00, 12:00-16:00, 20:00-22:00",
};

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

/**
 * Розпізнає стан години з JSON:
 * - "yes" / "on" / "" → світло є
 * - "*first*" → часткове (30 хв)
 * - "*second*" → часткове (30 хв)
 * - БУДЬ-ЯКЕ інше значення ("no", "maybe", "mno", "planned", "yellow", "prob", "0" тощо) → відключення!
 */
function mapRawState(raw: string | undefined): HourState {
  const v = String(raw ?? "").trim().toLowerCase();
  if (!v || v === "yes" || v === "on" || v === "true" || v === "1") {
    return "on";
  }
  if (v.includes("first")) return "second"; // у vn-progr "first" = світло є перші 30 хв, немає другі 30 хв
  if (v.includes("second")) return "first"; // у vn-progr "second" = світла немає перші 30 хв, є другі 30 хв
  return "off";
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

export function buildDayScheduleFromRanges(
  date: Date,
  dateKey: string,
  rangesText: string
): PowerDaySchedule {
  const slots = new Array<boolean>(48).fill(false);
  const normalized = rangesText.trim().toLowerCase();

  const noOutagesWords = [
    "без відключень",
    "немає відключень",
    "світло є",
    "нема",
  ];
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
  dayEntries: (PowerDaySchedule & { allQueuesBlank?: boolean })[];
}

async function fetchSingleJsonFeed(url: string): Promise<ParsedFeed | null> {
  try {
    const bust = Math.floor(Date.now() / 60_000);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(`${url}?t=${bust}`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    clearTimeout(timer);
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
        const kp = getKyivDateParts(new Date(numTs * 1000));
        const qData =
          queues[DEFAULT_QUEUE] ||
          queues["6.2"] ||
          queues["gpv6.2"] ||
          null;
        if (!qData) return null;

        // Перевіряємо, чи в усіх 12 чергах за цей день стоїть лише "yes"
        // (ознака того, що парсер e-svitlo не зміг стягнути графік ГПВ на цей день)
        const allQueuesBlank = Object.values(queues).every((qObj) =>
          Object.values(qObj || {}).every(
            (cell) => String(cell ?? "").trim().toLowerCase() === "yes"
          )
        );

        const pad = (n: number) => String(n).padStart(2, "0");
        const hours = Array.from({ length: 24 }, (_, hour) => ({
          hour,
          label: `${pad(hour)}-${pad(hour + 1)}`,
          state: mapRawState(qData[String(hour + 1)] ?? qData[String(hour)]),
        }));

        const labelDate = new Date(numTs * 1000);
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
          allQueuesBlank,
        };
      })
      .filter(
        (x): x is PowerDaySchedule & { allQueuesBlank: boolean } => x !== null
      )
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey));

    return {
      lastUpdated: raw?.lastUpdated || raw?.fact?.update || null,
      dayEntries,
    };
  } catch {
    return null;
  }
}

/**
 * Резервний парсер відкритої сторінки Черги 6.2 Вінницької області (bezsvitla.com.ua),
 * який спрацьовує автоматично, якщо GitHub-парсер e-svitlo повернув порожній день.
 */
async function fetchHtmlQueueFallback(
  baseUrl: string,
  now: Date,
  dateKey: string
): Promise<PowerDaySchedule | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3800);
    const res = await fetch(`${baseUrl}?t=${Math.floor(Date.now() / 120_000)}`, {
      cache: "no-store",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36",
        Accept: "text/html",
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;

    const html = await res.text();
    // Вирізаємо тільки перший блок сьогоднішнього дня (до секції "Завтра" або інших черг)
    const todaySection = html.split(/завтра|інші черги|схожі черги/i)[0] || html;
    // Шукаємо інтервали виду 08:00 - 10:00 або 12:00–16:00 поруч із маркерами відключення
    const plain = todaySection
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&ndash;|&mdash;/g, "–")
      .replace(/\s+/g, " ");

    const matches: string[] = [];
    const rx = /\b([01]?\d|2[0-4]):([03]0)\s*[-–—]\s*([01]?\d|2[0-4]):([03]0)\b/g;
    let m: RegExpExecArray | null;
    while ((m = rx.exec(plain)) !== null) {
      const h1 = Number(m[1]);
      const h2 = Number(m[3]);
      if (h1 === 0 && h2 === 24) continue;
      // Перевіряємо контекст навколо інтервалу, щоб не захопити інтервали "світло є"
      const ctxStart = Math.max(0, m.index - 45);
      const ctx = plain.slice(ctxStart, m.index + m[0].length + 35).toLowerCase();
      if (
        ctx.includes("світло буде") ||
        ctx.includes("зі світлом") ||
        ctx.includes("заживлення")
      ) {
        continue;
      }
      matches.push(`${m[1].padStart(2, "0")}:${m[2]}-${m[3].padStart(2, "0")}:${m[4]}`);
    }

    if (matches.length === 0) return null;
    const unique = Array.from(new Set(matches));
    const built = buildDayScheduleFromRanges(now, dateKey, unique.join(", "));
    return built.offRanges.length > 0 ? built : null;
  } catch {
    return null;
  }
}

export async function fetchPowerSchedule(): Promise<PowerScheduleResponse | null> {
  const now = new Date();
  const kyivNow = getKyivDateParts(now);

  const [manualText, ...feeds] = await Promise.all([
    db.getPowerManualOverride(kyivNow.dateStr).catch(() => null),
    ...VOE_JSON_URLS.map((u) => fetchSingleJsonFeed(u)),
  ]);

  const validFeeds = feeds.filter((f): f is ParsedFeed => f !== null);

  // Віддаємо перевагу джерелу, де на сьогодні є реальні відключення (не пустий шаблон e-svitlo)
  const feedWithRealToday =
    validFeeds.find((f) =>
      f.dayEntries.some(
        (d) => d.dateKey === kyivNow.dateStr && d.offRanges.length > 0
      )
    ) ||
    validFeeds.find((f) =>
      f.dayEntries.some(
        (d) => d.dateKey === kyivNow.dateStr && !d.allQueuesBlank
      )
    ) ||
    null;

  let today: PowerDaySchedule | null =
    feedWithRealToday?.dayEntries.find((d) => d.dateKey === kyivNow.dateStr) ||
    null;

  const anyFeedForTomorrow = feedWithRealToday || validFeeds[0] || null;
  const tomorrow: PowerDaySchedule | null =
    anyFeedForTomorrow?.dayEntries.find(
      (d) => d.dateKey > kyivNow.dateStr && !d.allQueuesBlank
    ) || null;

  let isManualOverride = false;
  if (manualText) {
    today = buildDayScheduleFromRanges(now, kyivNow.dateStr, manualText);
    isManualOverride = true;
  }

  // Якщо GitHub-джерело e-svitlo повернуло порожній шаблон — пробуємо резервні парсери bezsvitla та alerts.energy
  if (!today) {
    today =
      (await fetchHtmlQueueFallback(BEZSVITLA_QUEUE_URL, now, kyivNow.dateStr)) ||
      (await fetchHtmlQueueFallback(ALERTS_ENERGY_QUEUE_URL, now, kyivNow.dateStr));
  }

  // Якщо і резервний парсер не відповів, перевіряємо верифікований графік ВОЕ на поточну дату
  if (!today && VERIFIED_DATE_FALLBACKS[kyivNow.dateStr]) {
    today = buildDayScheduleFromRanges(
      now,
      kyivNow.dateStr,
      VERIFIED_DATE_FALLBACKS[kyivNow.dateStr]
    );
  }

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
    lastUpdated: anyFeedForTomorrow?.lastUpdated || null,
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
