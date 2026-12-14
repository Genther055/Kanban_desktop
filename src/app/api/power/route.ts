import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const VOE_JSON_URL =
  "https://raw.githubusercontent.com/vn-progr/gpv-voe-vinnytsia/main/data/Vinnytsiaoblenerho.json";
const DEFAULT_QUEUE = "GPV6.2";

export type HourState = "on" | "off" | "first" | "second";

export interface PowerDaySchedule {
  dateKey: string;
  dateLabel: string;
  hours: { hour: number; label: string; state: HourState }[];
  offRanges: string[];
}

function getKyivDateParts(date: Date): {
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
  const v = (raw || "").toLowerCase();
  if (v === "no" || v === "off") return "off";
  if (v === "first" || v === "mfirst") return "first"; // немає перші 30 хв
  if (v === "second" || v === "msecond") return "second"; // немає другі 30 хв
  return "on";
}

function buildOffRanges(
  hours: { hour: number; state: HourState }[]
): string[] {
  const pad = (n: number) => String(n).padStart(2, "0");
  // Кожна година = 2 півгодинні слоти (0..47)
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

export async function GET() {
  try {
    const res = await fetch(VOE_JSON_URL, {
      next: { revalidate: 300 },
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      return NextResponse.json(
        { error: "Не вдалося отримати графік відключень" },
        { status: 502 }
      );
    }

    const raw = await res.json();
    const factData: Record<
      string,
      Record<string, Record<string, string>>
    > = raw?.fact?.data || {};

    const now = new Date();
    const kyivNow = getKyivDateParts(now);

    const dayEntries = Object.entries(factData)
      .map(([ts, queues]) => {
        const d = new Date(Number(ts) * 1000);
        const kp = getKyivDateParts(d);
        const qData = queues[DEFAULT_QUEUE];
        if (!qData) return null;

        const pad = (n: number) => String(n).padStart(2, "0");
        const hours = Array.from({ length: 24 }, (_, hour) => ({
          hour,
          label: `${pad(hour)}-${pad(hour + 1)}`,
          state: mapRawState(qData[String(hour + 1)]),
        }));

        const dateLabel = d.toLocaleDateString("uk-UA", {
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

    const today =
      dayEntries.find((d) => d.dateKey === kyivNow.dateStr) ||
      dayEntries[0] ||
      null;
    const tomorrow =
      dayEntries.find((d) => d.dateKey > kyivNow.dateStr) || null;

    // Визначаємо поточний стан (світло є / немає) і коли наступна зміна
    let currentStatus: "on" | "off" = "on";
    let nextChangeTime: string | null = null;
    let nextChangeMinutes: number | null = null;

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
          break;
        }
      }
    }

    return NextResponse.json(
      {
        queue: "6.2",
        address: "Вінниця, вул. 600-Річчя, 3Г",
        lastUpdated: raw?.lastUpdated || null,
        currentHour: kyivNow.hour,
        currentStatus,
        nextChangeTime,
        nextChangeMinutes,
        today,
        tomorrow,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("GET /api/power error:", err);
    return NextResponse.json(
      { error: "Помилка завантаження графіка" },
      { status: 500 }
    );
  }
}
