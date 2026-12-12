import { NextResponse } from "next/server";
import { getCurrentUser, hashPassword } from "@/lib/auth";
import { db } from "@/lib/db";
import { SEED_EMPLOYEES } from "@/lib/seed-employees";

/**
 * Додає відсутніх працівників (відділ «Склад» + Валерія Воронюк),
 * НЕ змінюючи паролі/коди та не видаляючи жодних задач!
 */
export async function POST() {
  try {
    const current = await getCurrentUser();
    if (!current || current.role !== "admin") {
      return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });
    }

    const existingUsers = await db.listUsers();
    const byUsername = new Map(
      existingUsers.map((u) => [u.username.toLowerCase(), u])
    );

    let addedCount = 0;

    for (const emp of SEED_EMPLOYEES) {
      if (!byUsername.has(emp.username.toLowerCase())) {
        await db.createUser({
          username: emp.username,
          password_hash: hashPassword(emp.pin_code),
          pin_code: emp.pin_code,
          full_name: emp.full_name,
          department: emp.department,
          secondary_department: emp.secondary_department ?? null,
          role: emp.role,
        });
        addedCount++;
      }
    }

    return NextResponse.json({ addedCount });
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : "Помилка додавання працівників";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
