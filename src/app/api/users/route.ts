import crypto from "crypto";
import { NextResponse } from "next/server";
import { getCurrentUser, hashPassword, toSafeUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isValidDepartment } from "@/lib/types";

function makeSlugUsername(fullName: string): string {
  const map: Record<string, string> = {
    а: "a", б: "b", в: "v", г: "h", ґ: "g", д: "d", е: "e", є: "ye",
    ж: "zh", з: "z", и: "y", і: "i", ї: "yi", й: "y", к: "k", л: "l",
    м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u",
    ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch", ю: "yu", я: "ya",
  };
  const base = fullName
    .toLowerCase()
    .split("")
    .map((ch) => map[ch] ?? (/[a-z0-9]/.test(ch) ? ch : "_"))
    .join("")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 20);
  return base || `user_${crypto.randomBytes(2).toString("hex")}`;
}

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const current = await getCurrentUser();
    if (!current) {
      return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
    }

    const allUsers = await db.listUsers();
    const isAdmin = current.role === "admin";
    const list = isAdmin ? allUsers : allUsers.filter((u) => u.is_active);

    return NextResponse.json(
      {
        users: list.map((u) => toSafeUser(u, isAdmin)),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("GET /api/users error:", err);
    return NextResponse.json(
      { error: "Не вдалося завантажити працівників" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const current = await getCurrentUser();
    if (!current || current.role !== "admin") {
      return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });
    }

    const body = await request.json();

    // Масове додавання працівників
    if (Array.isArray(body?.items)) {
      const created = [];
      const errors: string[] = [];

      for (const item of body.items) {
        const fullName = String(item?.full_name ?? "").trim();
        const username =
          String(item?.username ?? "").trim() || makeSlugUsername(fullName);
        const password = String(item?.password ?? "").trim();
        const department = String(item?.department ?? "").trim();
        const role = item?.role === "admin" ? "admin" : "employee";

        if (!password || !fullName || !isValidDepartment(department)) {
          errors.push(`Пропущено некоректний рядок: ${fullName || "?"}`);
          continue;
        }
        try {
          const user = await db.createUser({
            username,
            password_hash: hashPassword(password),
            pin_code: password,
            full_name: fullName,
            department,
            secondary_department: isValidDepartment(
              String(item?.secondary_department ?? "")
            )
              ? item.secondary_department
              : null,
            role,
            telegram_chat_id: item?.telegram_chat_id || null,
          });
          created.push(toSafeUser(user, true));
        } catch (e: unknown) {
          const msg = e instanceof Error ? e.message : "помилка";
          errors.push(`${fullName}: ${msg}`);
        }
      }

      return NextResponse.json({ created, errors }, { status: 201 });
    }

    // Створення одного працівника
    const fullName = String(body?.full_name ?? "").trim();
    const position =
      typeof body?.position === "string" ? body.position.trim() || null : null;
    const username =
      String(body?.username ?? "").trim() || makeSlugUsername(fullName);
    const password = String(body?.password ?? "").trim();
    const department = String(body?.department ?? "").trim();
    const secondaryDepartment =
      typeof body?.secondary_department === "string" &&
      isValidDepartment(body.secondary_department)
        ? body.secondary_department
        : null;
    const role = body?.role === "admin" ? "admin" : "employee";
    const telegramChatId =
      typeof body?.telegram_chat_id === "string"
        ? body.telegram_chat_id.trim() || null
        : null;

    if (!password || !fullName) {
      return NextResponse.json(
        { error: "Заповніть ПІБ та 3-значний пароль" },
        { status: 400 }
      );
    }
    if (!isValidDepartment(department)) {
      return NextResponse.json(
        { error: "Оберіть коректний відділ" },
        { status: 400 }
      );
    }

    const user = await db.createUser({
      username,
      password_hash: hashPassword(password),
      pin_code: password,
      full_name: fullName,
      position,
      department,
      secondary_department: secondaryDepartment,
      role,
      telegram_chat_id: telegramChatId,
    });

    return NextResponse.json(
      { user: toSafeUser(user, true) },
      { status: 201 }
    );
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Помилка створення працівника";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
