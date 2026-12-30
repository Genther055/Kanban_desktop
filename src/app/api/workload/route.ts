import { NextResponse } from "next/server";
import { getCurrentUser, toSafeUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { DepartmentId, TaskPriority, TaskStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

export interface WorkloadTaskSummary {
  id: string;
  title: string;
  department: DepartmentId;
  due_date: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  assigned_to: string;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  paused_total_ms?: number;
}

export async function GET() {
  try {
    const current = await getCurrentUser();
    if (!current) {
      return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
    }

    await db.touchUserPresence(current.id).catch(() => {});

    const isAdmin = current.role === "admin";
    const [allUsers, allTasks] = await Promise.all([
      db.listUsers(),
      db.listTasks(),
    ]);

    // Не-адмінам приховуємо відділ «Бухгалтерія» (accounting)
    const visibleUsers = allUsers
      .filter((u) => {
        if (!u.is_active) return false;
        if (u.username === "admin") return false;
        if (!isAdmin && u.department === "accounting") return false;
        return true;
      })
      .map((u) => toSafeUser(u, false));

    const visibleUserIds = new Set(visibleUsers.map((u) => u.id));

    // Віддаємо лише агреговані метрики (без назв і текстів чужих задач)
    const workloadTasks: WorkloadTaskSummary[] = allTasks
      .filter((t) => {
        if (!isAdmin && t.department === "accounting") return false;
        if (!isAdmin && !visibleUserIds.has(t.assigned_to) && t.department === "accounting") {
          return false;
        }
        return true;
      })
      .map((t) => ({
        id: t.id,
        title: t.title,
        department: t.department,
        due_date: t.due_at ?? null,
        status: t.status,
        priority: t.priority,
        assigned_to: t.assigned_to,
        created_at: t.created_at,
        started_at: t.started_at,
        completed_at: t.completed_at,
        paused_total_ms: t.paused_total_ms || 0,
      }));

    return NextResponse.json(
      {
        isAdmin,
        users: visibleUsers,
        tasks: workloadTasks,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("GET /api/workload error:", err);
    return NextResponse.json(
      { error: "Не вдалося завантажити дані про завантаженість" },
      { status: 500 }
    );
  }
}
