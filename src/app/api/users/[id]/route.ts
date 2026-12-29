import { NextResponse } from "next/server";
import { getCurrentUser, hashPassword, toSafeUser } from "@/lib/auth";
import { db, UpdateUserInput } from "@/lib/db";
import { isValidDepartment, serializeExtraDepartments } from "@/lib/types";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const current = await getCurrentUser();
    if (!current || current.role !== "admin") {
      return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });
    }

    const { id } = await context.params;
    const body = await request.json();
    const updates: UpdateUserInput = {};

    if (typeof body.full_name === "string" && body.full_name.trim()) {
      updates.full_name = body.full_name.trim();
    }
    if (typeof body.position === "string") {
      updates.position = body.position.trim() || null;
    }
    if (typeof body.department === "string" && isValidDepartment(body.department)) {
      updates.department = body.department;
    }
    if (body.secondary_department === "" || body.secondary_department === null) {
      updates.secondary_department = null;
    } else if (
      typeof body.secondary_department === "string" ||
      Array.isArray(body.secondary_department)
    ) {
      updates.secondary_department = serializeExtraDepartments(
        body.secondary_department,
        updates.department
      );
    }
    if (body.role === "admin" || body.role === "employee") {
      updates.role = body.role;
    }
    if (typeof body.is_active === "boolean") {
      updates.is_active = body.is_active;
    }
    if (typeof body.telegram_chat_id === "string") {
      updates.telegram_chat_id = body.telegram_chat_id.trim() || null;
    }
    if (typeof body.card_code === "string" || body.card_code === null) {
      updates.card_code =
        typeof body.card_code === "string" ? body.card_code.trim() || null : null;
    }
    if (typeof body.password === "string" && body.password.trim()) {
      const pw = body.password.trim();
      updates.password_hash = hashPassword(pw);
      updates.pin_code = pw;
    }

    const updated = await db.updateUser(id, updates);
    if (!updated) {
      return NextResponse.json(
        { error: "Працівника не знайдено" },
        { status: 404 }
      );
    }
    return NextResponse.json({ user: toSafeUser(updated, true) });
  } catch (err) {
    console.error("PATCH /api/users/[id] error:", err);
    return NextResponse.json(
      { error: "Не вдалося оновити працівника" },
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
    if (!current || current.role !== "admin") {
      return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });
    }

    const { id } = await context.params;
    if (id === current.id) {
      return NextResponse.json(
        { error: "Не можна видалити власний акаунт" },
        { status: 400 }
      );
    }

    await db.deleteUser(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/users/[id] error:", err);
    return NextResponse.json(
      { error: "Не вдалося видалити працівника" },
      { status: 500 }
    );
  }
}
