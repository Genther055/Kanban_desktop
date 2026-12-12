import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { notifyAdminsSupportTicket } from "@/lib/notifications";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const current = await getCurrentUser();
    if (!current) {
      return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
    }

    const result = await db.listSupportTickets(
      current.role === "admin" ? undefined : { userId: current.id }
    );
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("GET /api/support error:", err);
    return NextResponse.json(
      { error: "Не вдалося завантажити звернення" },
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

    const body = await request.json();
    const message = String(body?.message ?? "").trim();
    if (!message) {
      return NextResponse.json(
        { error: "Опишіть або продиктуйте ваше питання" },
        { status: 400 }
      );
    }

    const ticket = await db.createSupportTicket({
      user_id: current.id,
      user_name: current.full_name,
      department: current.department,
      message,
    });

    await notifyAdminsSupportTicket({
      senderId: current.id,
      senderName: current.full_name,
      senderDepartment: current.department,
      message,
    });

    return NextResponse.json({ ticket }, { status: 201 });
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : "Не вдалося надіслати звернення";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const current = await getCurrentUser();
    if (!current || current.role !== "admin") {
      return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });
    }

    const body = await request.json();
    const id = String(body?.id ?? "").trim();
    const status = body?.status === "resolved" ? "resolved" : "open";
    if (!id) {
      return NextResponse.json({ error: "Не вказано ID" }, { status: 400 });
    }

    const updated = await db.updateSupportTicketStatus(id, status);
    return NextResponse.json({ ticket: updated });
  } catch (err) {
    console.error("PATCH /api/support error:", err);
    return NextResponse.json(
      { error: "Не вдалося оновити статус" },
      { status: 500 }
    );
  }
}
