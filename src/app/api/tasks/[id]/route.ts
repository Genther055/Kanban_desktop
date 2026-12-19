import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db, UpdateTaskInput } from "@/lib/db";
import { notifyTaskAssigned } from "@/lib/notifications";
import {
  DEPARTMENT_MAP,
  isValidDepartment,
  isValidStatus,
  TaskStatus,
} from "@/lib/types";

const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "Виконати",
  in_progress: "В роботі",
  done: "Готово",
};

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const current = await getCurrentUser();
    if (!current) {
      return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
    }

    await db.touchUserPresence(current.id).catch(() => {});

    const { id } = await context.params;
    const existing = await db.getTaskById(id);
    if (!existing) {
      return NextResponse.json(
        { error: "Задачу не знайдено" },
        { status: 404 }
      );
    }

    const body = await request.json();

    // Окрема фіксація реального перегляду задачі виконавцем (✓✓)
    if (body.mark_seen === true) {
      if (existing.assigned_to === current.id && !existing.seen_at) {
        const updated = await db.updateTask(id, {
          seen_at: new Date().toISOString(),
        });
        return NextResponse.json({ task: updated });
      }
      const all = await db.listTasks({ department: existing.department });
      const currentTask = all.find((t) => t.id === id) ?? null;
      return NextResponse.json({ task: currentTask });
    }

    const updates: UpdateTaskInput = {};
    const now = new Date().toISOString();

    if (typeof body.title === "string" && body.title.trim()) {
      updates.title = body.title.trim();
    }
    if (typeof body.description === "string") {
      updates.description = body.description.trim();
    }
    if (
      typeof body.department === "string" &&
      isValidDepartment(body.department)
    ) {
      updates.department = body.department;
    }
    if (body.priority === "normal" || body.priority === "urgent") {
      updates.priority = body.priority;
    }
    if (body.due_at === null || body.due_at === "") {
      updates.due_at = null;
    } else if (typeof body.due_at === "string" && body.due_at.trim()) {
      const parsedDue = new Date(body.due_at);
      if (!Number.isNaN(parsedDue.getTime())) {
        updates.due_at = parsedDue.toISOString();
      }
    }

    let assigneeChanged = false;
    if (
      typeof body.assigned_to === "string" &&
      body.assigned_to &&
      body.assigned_to !== existing.assigned_to
    ) {
      updates.assigned_to = body.assigned_to;
      assigneeChanged = true;
    }

    if (typeof body.status === "string" && isValidStatus(body.status)) {
      updates.status = body.status;
      if (body.status === "todo") {
        updates.completed_at = null;
      } else if (body.status === "in_progress") {
        if (!existing.started_at) {
          updates.started_at = now;
        }
        if (!existing.seen_at && existing.assigned_to === current.id) {
          updates.seen_at = now;
        }
        updates.completed_at = null;
        // Якщо інший працівник відділу бере вільну/чужу задачу в роботу —
        // автоматично стає її виконавцем
        if (
          existing.status === "todo" &&
          current.role !== "admin" &&
          !updates.assigned_to &&
          existing.assigned_to !== current.id
        ) {
          updates.assigned_to = current.id;
          if (!existing.seen_at) {
            updates.seen_at = now;
          }
        }
      } else if (body.status === "done") {
        if (!existing.started_at) {
          updates.started_at = now;
        }
        if (!existing.seen_at && existing.assigned_to === current.id) {
          updates.seen_at = now;
        }
        updates.completed_at = now;
      }
    }

    const updated = await db.updateTask(id, updates);
    if (!updated) {
      return NextResponse.json(
        { error: "Не вдалося оновити задачу" },
        { status: 500 }
      );
    }

    if (assigneeChanged && updated.assigned_to !== current.id) {
      await notifyTaskAssigned({
        recipientUserId: updated.assigned_to,
        senderName: current.full_name,
        senderDepartment: current.department,
        taskId: updated.id,
        taskTitle: updated.title,
        taskDepartment: updated.department,
        isUrgent: updated.priority === "urgent",
      });
    }

    // Запис у журнал активності
    if (updates.status && updates.status !== existing.status) {
      const claimedNote =
        updates.assigned_to === current.id && existing.assigned_to !== current.id
          ? ` (перехоплено в роботу)`
          : "";
      await db.createActivityLog({
        action: "moved",
        task_id: updated.id,
        task_title: updated.title,
        department: updated.department,
        actor_id: current.id,
        actor_name: current.full_name,
        details: `${STATUS_LABELS[existing.status]} → ${STATUS_LABELS[updates.status]}${claimedNote}`,
      });
    }

    // Точний журнал змін «Було → Стало» для назви, коментаря, виконавця, відділу, терміновості
    const changeParts: string[] = [];
    if (updates.title !== undefined && updates.title !== existing.title) {
      changeParts.push(`Назва: «${existing.title}» → «${updates.title}»`);
    }
    if (
      updates.description !== undefined &&
      existing.description.trim().length > 0 &&
      updates.description !== existing.description
    ) {
      changeParts.push(
        `Коментар: «${existing.description}» → «${updates.description || "видалено"}»`
      );
    }
    if (assigneeChanged) {
      const prevUser = await db.getUserById(existing.assigned_to);
      changeParts.push(
        `Виконавець: ${prevUser?.full_name ?? "Невідомо"} → ${updated.assignee_name}`
      );
    }
    if (
      updates.department !== undefined &&
      updates.department !== existing.department
    ) {
      const oldDept = DEPARTMENT_MAP[existing.department]?.name ?? existing.department;
      const newDept = DEPARTMENT_MAP[updates.department]?.name ?? updates.department;
      changeParts.push(`Відділ: ${oldDept} → ${newDept}`);
    }
    if (
      updates.priority !== undefined &&
      updates.priority !== existing.priority
    ) {
      const oldPrio = existing.priority === "urgent" ? "Термінова" : "Звичайна";
      const newPrio = updates.priority === "urgent" ? "Термінова" : "Звичайна";
      changeParts.push(`Пріоритет: ${oldPrio} → ${newPrio}`);
    }
    if (
      updates.due_at !== undefined &&
      existing.due_at &&
      updates.due_at !== existing.due_at
    ) {
      const fmt = (iso: string | null) =>
        iso
          ? new Date(iso).toLocaleString("uk-UA", {
              day: "2-digit",
              month: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            })
          : "прибрано";
      changeParts.push(`Дедлайн: ${fmt(existing.due_at)} → ${fmt(updates.due_at)}`);
    }

    if (changeParts.length > 0) {
      await db.createActivityLog({
        action: "edited",
        task_id: updated.id,
        task_title: updated.title,
        department: updated.department,
        actor_id: current.id,
        actor_name: current.full_name,
        details: changeParts.join(" · "),
      });
    }

    return NextResponse.json({ task: updated });
  } catch (err) {
    console.error("PATCH /api/tasks/[id] error:", err);
    return NextResponse.json(
      { error: "Помилка оновлення задачі" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const current = await getCurrentUser();
    if (!current) {
      return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
    }

    const { id } = await context.params;
    const existing = await db.getTaskById(id);
    if (!existing) {
      return NextResponse.json(
        { error: "Задачу не знайдено" },
        { status: 404 }
      );
    }

    const allowedDept =
      existing.department === current.department ||
      existing.department === current.secondary_department;

    if (
      current.role !== "admin" &&
      !allowedDept &&
      existing.created_by !== current.id &&
      existing.assigned_to !== current.id
    ) {
      return NextResponse.json(
        { error: "Немає доступу для видалення цієї задачі" },
        { status: 403 }
      );
    }

    const assignee = await db.getUserById(existing.assigned_to);
    await db.createActivityLog({
      action: "deleted",
      task_id: existing.id,
      task_title: existing.title,
      department: existing.department,
      actor_id: current.id,
      actor_name: current.full_name,
      details: `Була в колонці «${STATUS_LABELS[existing.status]}» · Виконавець: ${assignee?.full_name ?? "Невідомо"}`,
    });

    await db.deleteTask(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/tasks/[id] error:", err);
    return NextResponse.json(
      { error: "Помилка видалення задачі" },
      { status: 500 }
    );
  }
}
