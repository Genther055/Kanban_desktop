import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { notifyChatMessage } from "@/lib/notifications";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const current = await getCurrentUser();
    if (!current) {
      return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
    }

    await db.touchUserPresence(current.id).catch(() => {});

    const { searchParams } = new URL(request.url);
    const threadParam = searchParams.get("thread");

    if (current.role !== "admin") {
      const messages = await db.listAdminChatMessages(current.id);
      const unreadCount = messages.filter((m) => !m.read_by_user).length;
      return NextResponse.json(
        { messages, unreadCount },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // Для адміністратора віддаємо всі повідомлення (або конкретний діалог) + лічильник непрочитаних
    const allMessages = await db.listAdminChatMessages(
      threadParam ? threadParam : undefined
    );
    const unreadCount = allMessages.filter((m) => !m.read_by_admin).length;

    return NextResponse.json(
      { messages: allMessages, unreadCount },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("GET /api/chat error:", err);
    return NextResponse.json(
      { error: "Не вдалося завантажити чат" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const current = await getCurrentUser();
    if (!current) {
      return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
    }

    await db.touchUserPresence(current.id).catch(() => {});

    const body = await request.json();
    const text = String(body?.text ?? "").trim();
    if (!text) {
      return NextResponse.json(
        { error: "Введіть або продиктуйте повідомлення" },
        { status: 400 }
      );
    }

    let threadUserId = current.id;
    let threadDepartment = current.department;

    if (current.role === "admin") {
      const targetId = String(body?.thread_user_id ?? "").trim();
      if (!targetId) {
        return NextResponse.json(
          { error: "Оберіть колегу для відповіді" },
          { status: 400 }
        );
      }
      const targetUser = await db.getUserById(targetId);
      if (!targetUser) {
        return NextResponse.json(
          { error: "Працівника не знайдено" },
          { status: 404 }
        );
      }
      threadUserId = targetUser.id;
      threadDepartment = targetUser.department;
    }

    const message = await db.createAdminChatMessage({
      thread_user_id: threadUserId,
      sender_id: current.id,
      sender_name: current.full_name,
      sender_role: current.role,
      department: threadDepartment,
      text,
    });

    // Одразу позначаємо попередні повідомлення в цьому діалозі як прочитані відправником
    await db
      .markAdminChatThreadRead(threadUserId, current.role)
      .catch(() => {});

    await notifyChatMessage({
      senderId: current.id,
      senderName: current.full_name,
      senderRole: current.role,
      senderDepartment: current.department,
      threadUserId,
      text,
    }).catch((err) => {
      console.error("Chat push error:", err);
    });

    return NextResponse.json({ message }, { status: 201 });
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : "Не вдалося надіслати повідомлення";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const current = await getCurrentUser();
    if (!current) {
      return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const threadUserId =
      current.role === "admin"
        ? String(body?.thread_user_id ?? "").trim()
        : current.id;

    if (!threadUserId) {
      return NextResponse.json({ error: "Не вказано діалог" }, { status: 400 });
    }

    await db.markAdminChatThreadRead(threadUserId, current.role);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("PATCH /api/chat error:", err);
    return NextResponse.json(
      { error: "Не вдалося оновити статус прочитання" },
      { status: 500 }
    );
  }
}
