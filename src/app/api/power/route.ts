import { NextResponse } from "next/server";
import { fetchPowerSchedule } from "@/lib/power";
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
    await checkAndBroadcastPowerAlert(schedule).catch((err) => {
      console.error("Power alert broadcast error:", err);
    });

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
