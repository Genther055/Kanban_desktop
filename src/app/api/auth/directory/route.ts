import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { DirectoryUser } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const all = await db.listUsers();
    const directory: DirectoryUser[] = all
      .filter((u) => u.is_active)
      .map((u) => ({
        id: u.id,
        full_name: u.full_name,
        department: u.department,
        secondary_department: u.secondary_department ?? null,
      }));
    return NextResponse.json(
      { users: directory },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("GET /api/auth/directory error:", err);
    return NextResponse.json(
      { users: [] },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
