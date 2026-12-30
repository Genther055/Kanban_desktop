import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  DEPARTMENT_MAP,
  DepartmentId,
  isValidDepartment,
  userHasDepartment,
} from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    const current = await getCurrentUser();
    if (!current) {
      return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
    }

    const payload = await req.json();
    const body = typeof payload?.body === "string" ? payload.body.trim() : "";
    const department =
      typeof payload?.department === "string" ? payload.department.trim() : "";
    const userIds = Array.isArray(payload?.user_ids)
      ? payload.user_ids.filter((id: unknown): id is string => typeof id === "string" && id.trim().length > 0)
      : [];

    if (!body) {
      return NextResponse.json(
        { error: "Введіть текст оголошення" },
        { status: 400 }
      );
    }

    const users = await db.listUsers();
    let recipients = [];
    let title = `📢 Оголошення від ${current.full_name}`;

    if (userIds.length > 0) {
      const idSet = new Set(userIds);
      recipients = users.filter(
        (u) => u.is_active && u.id !== current.id && idSet.has(u.id)
      );
    } else {
      if (department !== "all" && !isValidDepartment(department)) {
        return NextResponse.json(
          { error: "Оберіть відділ або конкретних людей" },
          { status: 400 }
        );
      }

      recipients = users.filter((u) => {
        if (!u.is_active || u.id === current.id) return false;
        if (department === "all") return true;
        return userHasDepartment(u, department);
      });

      const deptLabel =
        department === "all"
          ? "Усі відділи"
          : DEPARTMENT_MAP[department as DepartmentId]?.name ?? department;
      title = `📢 Оголошення (${deptLabel}) від ${current.full_name}`;
    }

    await Promise.all(
      recipients.map((u) =>
        db.createNotification({
          user_id: u.id,
          task_id: null,
          title,
          body,
        })
      )
    );

    return NextResponse.json({ ok: true, count: recipients.length });
  } catch (err) {
    console.error("POST /api/announcements error:", err);
    return NextResponse.json(
      { error: "Не вдалося надіслати оголошення" },
      { status: 500 }
    );
  }
}
