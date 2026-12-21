import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fetchPowerSchedule, getKyivDateParts } from "@/lib/power";
import { checkAndBroadcastPowerAlert } from "@/lib/notifications";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const schedule = await fetchPowerSchedule();
    if (!schedule) {
      return NextResponse.json(
        { error: "Не вдалося отримати графік відключень" },
        { status: 502 }
      );
    }

    // Якщо до вимкнення/увімкнення 10–15 хв — одноразово розсилаємо Push усім працівникам
    if (!schedule.isStale) {
      await checkAndBroadcastPowerAlert(schedule).catch((err) => {
        console.error("Power alert broadcast error:", err);
      });
    }

    return NextResponse.json(schedule, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("GET /api/power error:", err);
    return NextResponse.json(
      { error: "Помилка завантаження графіка" },
      { status: 500 }
    );
  }
}

/**
 * Дозволяє Адміністратору задати або очистити ручний графік відключень на сьогодні,
 * якщо стороннє джерело Вінницяобленерго тимчасово затримує публікацію.
 */
export async function POST(request: Request) {
  try {
    const current = await getCurrentUser();
    if (!current || current.role !== "admin") {
      return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });
    }

    const body = await request.json();
    const rangesText =
      typeof body?.ranges === "string" ? body.ranges.trim() : "";
    const kyivNow = getKyivDateParts(new Date());

    await db.setPowerManualOverride(kyivNow.dateStr, rangesText, {
      id: current.id,
      full_name: current.full_name,
      department: current.department,
    });

    const schedule = await fetchPowerSchedule();
    return NextResponse.json(schedule, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("POST /api/power error:", err);
    return NextResponse.json(
      { error: "Не вдалося зберегти графік" },
      { status: 500 }
    );
  }
}
