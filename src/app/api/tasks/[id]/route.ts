import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db, UpdateTaskInput } from "@/lib/db";
import { notifyTaskAssigned } from "@/lib/notifications";
import { isValidDepartment, isValidStatus } from "@/lib/types";

export async function PATCH(
  request: Request,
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

    const body = await request.json();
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
        }
      } else if (body.status === "done") {
        if (!existing.started_at) {
          updates.started_at = now;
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

    if (
      current.role !== "admin" &&
      existing.created_by !== current.id &&
      existing.assigned_to !== current.id
    ) {
      return NextResponse.json(
        { error: "Видалити задачу може автор, виконавець або адмін" },
        { status: 403 }
      );
    }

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
