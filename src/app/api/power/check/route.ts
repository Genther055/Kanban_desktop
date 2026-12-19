import { NextResponse } from "next/server";
import { fetchPowerSchedule } from "@/lib/power";
import { checkAndBroadcastPowerAlert } from "@/lib/notifications";

export const dynamic = "force-dynamic";

/**
 * Окремий ендпоінт для зовнішнього Cron (напр., cron-job.org кожні 5 хв),
 * щоб сповіщення про світло приходили навіть коли ніхто не відкрив додаток.
 */
export async function GET() {
  try {
    const schedule = await fetchPowerSchedule();
    if (!schedule) {
      return NextResponse.json(
        { ok: false, error: "Не вдалося отримати графік" },
        { status: 502 }
      );
    }

    const alertResult = await checkAndBroadcastPowerAlert(schedule);

    return NextResponse.json(
      {
        ok: true,
        currentStatus: schedule.currentStatus,
        nextChangeTime: schedule.nextChangeTime,
        nextChangeMinutes: schedule.nextChangeMinutes,
        nextChangeType: schedule.nextChangeType,
        ...alertResult,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("GET /api/power/check error:", err);
    return NextResponse.json(
      { ok: false, error: "Помилка перевірки графіка" },
      { status: 500 }
    );
  }
}
