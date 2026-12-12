import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { DepartmentId } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const current = await getCurrentUser();
    if (!current) {
      return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
    }

    if (current.role === "admin") {
      const result = await db.listActivityLogs({ limit: 200 });
      return NextResponse.json(result, {
        headers: { "Cache-Control": "no-store" },
      });
    }

    const departments: DepartmentId[] = [current.department];
    if (current.secondary_department) {
      departments.push(current.secondary_department);
    }

    const [result, allTasks] = await Promise.all([
      db.listActivityLogs({ departments, limit: 200 }),
      db.listTasks(),
    ]);

    const taskParticipants = new Map(
      allTasks.map((t) => [
        t.id,
        { created_by: t.created_by, assigned_to: t.assigned_to },
      ])
    );

    // Записи про зміну тексту («edited») бачать лише адмін та безпосередні учасники задачі
    const filteredLogs = result.logs.filter((log) => {
      if (log.action !== "edited") return true;
      if (log.actor_id === current.id) return true;
      if (log.task_id) {
        const p = taskParticipants.get(log.task_id);
        if (
          p &&
          (p.created_by === current.id || p.assigned_to === current.id)
        ) {
          return true;
        }
      }
      return false;
    });

    return NextResponse.json(
      { ...result, logs: filteredLogs },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("GET /api/activity error:", err);
    return NextResponse.json(
      { error: "Не вдалося завантажити журнал активності" },
      { status: 500 }
    );
  }
}
