import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const current = await getCurrentUser();
    if (!current) {
      return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
    }

    const body = await request.json();
    const logId = String(body?.logId ?? "").trim();
    if (!logId) {
      return NextResponse.json(
        { error: "Не вказано запис журналу" },
        { status: 400 }
      );
    }

    const log = await db.getActivityLogById(logId);
    if (!log || log.action !== "deleted") {
      return NextResponse.json(
        { error: "Запис про видалення не знайдено" },
        { status: 404 }
      );
    }

    const allowedDept =
      log.department === current.department ||
      log.department === current.secondary_department;

    if (current.role !== "admin" && !allowedDept) {
      return NextResponse.json(
        { error: "Немає доступу для відновлення цієї задачі" },
        { status: 403 }
      );
    }

    // Спробувати знайти оригінального виконавця з details ("Виконавець: Ім'я")
    let assigneeId = log.actor_id || current.id;
    const match = log.details.match(/Виконавець:\s*(.+)$/);
    if (match?.[1]) {
      const found = await db.getUserByIdentifier(match[1].trim());
      if (found) assigneeId = found.id;
    }

    const [restored] = await db.createTasks([
      {
        title: log.task_title,
        description: "",
        department: log.department,
        priority: "normal",
        created_by: current.id,
        assigned_to: assigneeId,
      },
    ]);

    await db.createActivityLog({
      action: "created",
      task_id: restored.id,
      task_title: restored.title,
      department: restored.department,
      actor_id: current.id,
      actor_name: current.full_name,
      details: `Відновлено з видалених · Виконавець: ${restored.assignee_name}`,
    });

    return NextResponse.json({ task: restored }, { status: 201 });
  } catch (err) {
    console.error("POST /api/activity/restore error:", err);
    return NextResponse.json(
      { error: "Не вдалося відновити задачу" },
      { status: 500 }
    );
  }
}
