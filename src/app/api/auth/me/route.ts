import { NextResponse } from "next/server";
import { getCurrentUser, hashPassword, toSafeUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await getCurrentUser();
    let onboardingCompleted = false;
    if (user) {
      await db.touchUserPresence(user.id).catch(() => {});
      onboardingCompleted = await db
        .hasCompletedOnboarding(user.id)
        .catch(() => false);
    }
    return NextResponse.json(
      {
        user,
        onboardingCompleted,
        storageMode: db.isSupabase() ? "supabase" : "local",
        vapidPublicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || null,
        telegramBotUsername:
          process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || null,
        aiVoiceEnabled: Boolean(process.env.GEMINI_API_KEY),
        appVersion: process.env.VERCEL_GIT_COMMIT_SHA || "local",
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("GET /api/auth/me error:", err);
    return NextResponse.json({ error: "Помилка сервера" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
    }

    const body = await request.json();
    const updates: {
      password_hash?: string;
      pin_code?: string;
      telegram_chat_id?: string | null;
    } = {};

    if (typeof body.telegram_chat_id === "string") {
      updates.telegram_chat_id = body.telegram_chat_id.trim() || null;
    }
    if (typeof body.new_password === "string" && body.new_password.trim()) {
      if (user.role !== "admin") {
        return NextResponse.json(
          { error: "Змінювати код входу може лише адміністратор" },
          { status: 403 }
        );
      }
      const pw = body.new_password.trim();
      if (pw.length < 3) {
        return NextResponse.json(
          { error: "Пароль має бути мінімум 3 цифри" },
          { status: 400 }
        );
      }
      updates.password_hash = hashPassword(pw);
      updates.pin_code = pw;
    }

    const updated = await db.updateUser(user.id, updates);
    if (!updated) {
      return NextResponse.json(
        { error: "Користувача не знайдено" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      user: toSafeUser(updated, updated.role === "admin"),
    });
  } catch (err) {
    console.error("PATCH /api/auth/me error:", err);
    return NextResponse.json(
      { error: "Не вдалося оновити профіль" },
      { status: 500 }
    );
  }
}
