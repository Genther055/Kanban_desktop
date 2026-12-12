import { NextResponse } from "next/server";
import { getCurrentUser, hashPassword } from "@/lib/auth";
import { db } from "@/lib/db";
import { SEED_EMPLOYEES } from "@/lib/seed-employees";

/**
 * Оновлює посади для всіх існуючих працівників і додає нових (Склад + Валерія Воронюк),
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

    let updatedCount = 0;
    let addedCount = 0;

    for (const emp of SEED_EMPLOYEES) {
      const existing = byUsername.get(emp.username.toLowerCase());
      if (existing) {
        if (existing.position !== emp.position) {
          await db.updateUser(existing.id, { position: emp.position });
          updatedCount++;
        }
      } else {
        await db.createUser({
          username: emp.username,
          password_hash: hashPassword(emp.pin_code),
          pin_code: emp.pin_code,
          full_name: emp.full_name,
          position: emp.position,
          department: emp.department,
          secondary_department: emp.secondary_department ?? null,
          role: emp.role,
        });
        addedCount++;
      }
    }

    return NextResponse.json({ updatedCount, addedCount });
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : "Помилка оновлення посад";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
