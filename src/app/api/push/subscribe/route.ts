import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { sendTestNotification } from "@/lib/notifications";

export async function POST(request: Request) {
  try {
    const current = await getCurrentUser();
    if (!current) {
      return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
    }

    const body = await request.json();
    const endpoint = String(body?.endpoint ?? "");
    const p256dh = String(body?.keys?.p256dh ?? "");
    const auth = String(body?.keys?.auth ?? "");

    if (!endpoint || !p256dh || !auth) {
      return NextResponse.json(
        { error: "Некоректні дані Push-підписки" },
        { status: 400 }
      );
    }

    await db.savePushSubscription({
      user_id: current.id,
      endpoint,
      p256dh,
      auth,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("POST /api/push/subscribe error:", err);
    return NextResponse.json(
      { error: "Не вдалося зберегти підписку" },
      { status: 500 }
    );
  }
}

export async function PUT() {
  try {
    const current = await getCurrentUser();
    if (!current) {
      return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
    }

    const result = await sendTestNotification(current.id);
    return NextResponse.json(result);
  } catch (err) {
    console.error("PUT /api/push/subscribe error:", err);
    return NextResponse.json(
      { error: "Помилка тестового сповіщення" },
      { status: 500 }
    );
  }
}
