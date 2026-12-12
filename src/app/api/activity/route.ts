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

    let departments: DepartmentId[] | undefined;
    if (current.role !== "admin") {
      departments = [current.department];
      if (current.secondary_department) {
        departments.push(current.secondary_department);
      }
    }

    const result = await db.listActivityLogs({ departments, limit: 200 });
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("GET /api/activity error:", err);
    return NextResponse.json(
      { error: "Не вдалося завантажити журнал активності" },
      { status: 500 }
    );
  }
}
