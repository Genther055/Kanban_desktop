import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { notifyChatMessage } from "@/lib/notifications";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const current = await getCurrentUser();
    if (!current) {
      return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
    }
    const { id } = await context.params;
    const task = await db.getTaskById(id);
    if (!task) {
      return NextResponse.json({ error: "Задачу не знайдено" }, { status: 404 });
    }
    const comments = await db.listTaskComments(id);
    return NextResponse.json({ comments });
  } catch (err) {
    console.error("GET /api/tasks/[id]/comments error:", err);
    return NextResponse.json(
      { error: "Не вдалося завантажити повідомлення" },
      { status: 500 }
    );
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const current = await getCurrentUser();
    if (!current) {
      return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
    }
    const { id } = await context.params;
    const task = await db.getTaskById(id);
    if (!task) {
      return NextResponse.json({ error: "Задачу не знайдено" }, { status: 404 });
    }

    const payload = await req.json();
    const body = typeof payload?.body === "string" ? payload.body.trim() : "";
    if (!body) {
      return NextResponse.json(
        { error: "Введіть текст повідомлення" },
        { status: 400 }
      );
    }

    const recipientId =
      typeof payload?.recipient_id === "string" && payload.recipient_id.trim()
        ? payload.recipient_id.trim()
        : null;

    const comment = await db.createTaskComment({
      task_id: id,
      author_id: current.id,
      recipient_id: recipientId,
      body,
    });

    if (recipientId && recipientId !== current.id) {
      await db.createNotification({
        user_id: recipientId,
        task_id: id,
        title: `💬 ${current.full_name} у задачі «${task.title}»`,
        body,
      });

      notifyChatMessage({
        senderId: current.id,
        senderName: current.full_name,
        senderRole: current.role,
        senderDepartment: current.department,
        threadUserId: recipientId,
        text: `[Задача: ${task.title}] ${body}`,
      }).catch((e) => console.error("notifyChatMessage error:", e));
    }

    return NextResponse.json({ comment }, { status: 201 });
  } catch (err) {
    console.error("POST /api/tasks/[id]/comments error:", err);
    return NextResponse.json(
      { error: "Не вдалося надіслати повідомлення" },
      { status: 500 }
    );
  }
}
