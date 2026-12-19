import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
    }

    await db.markOnboardingCompleted({
      id: user.id,
      full_name: user.full_name,
      department: user.department,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("POST /api/auth/onboarding error:", err);
    return NextResponse.json(
      { error: "Не вдалося зберегти статус навчання" },
      { status: 500 }
    );
  }
}
