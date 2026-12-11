import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { createSessionCookie, toSafeUser, verifyPassword } from "@/lib/auth";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const identifier = String(body?.identifier ?? body?.username ?? "").trim();
    const password = String(body?.password ?? "").trim();

    if (!identifier || !password) {
      return NextResponse.json(
        { error: "Введіть ім'я та 3-значний пароль" },
        { status: 400 }
      );
    }

    const user = await db.getUserByIdentifier(identifier);
    if (!user || !verifyPassword(password, user.password_hash)) {
      return NextResponse.json(
        { error: "Невірне ім'я або пароль" },
        { status: 401 }
      );
    }

    if (!user.is_active) {
      return NextResponse.json(
        { error: "Ваш акаунт деактивовано. Зверніться до адміністратора." },
        { status: 403 }
      );
    }

    await createSessionCookie(user.id);
    return NextResponse.json({ user: toSafeUser(user, user.role === "admin") });
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json(
      { error: "Помилка входу на сервері" },
      { status: 500 }
    );
  }
}
