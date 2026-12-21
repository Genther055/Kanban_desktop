import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { CreateTaskInput, db } from "@/lib/db";
import { notifyTaskAssigned } from "@/lib/notifications";
import {
  getUserDepartments,
  isValidDepartment,
  userHasDepartment,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const current = await getCurrentUser();
    if (!current) {
      return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const markSeen = searchParams.get("seen") === "1";

    // Обов'язково чекаємо (await), щоб Vercel Serverless не обірвав запис у Supabase
    await Promise.all([
      db.touchUserPresence(current.id).catch(() => {}),
      markSeen
        ? db.markTasksSeen(current.id).catch(() => {})
        : Promise.resolve(),
    ]);

    const deptParam = searchParams.get("department");
    const department =
      deptParam && isValidDepartment(deptParam) ? deptParam : undefined;

    const allTasks = await db.listTasks({ department });
    if (current.role === "admin") {
      return NextResponse.json(
        { tasks: allTasks },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const allowedDepts = new Set<string>(getUserDepartments(current));

    const tasks = allTasks.filter(
      (t) => allowedDepts.has(t.department) || t.created_by === current.id
    );
    return NextResponse.json(
      { tasks },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("GET /api/tasks error:", err);
    return NextResponse.json(
      { error: "Не вдалося завантажити задачі" },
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

    // Фіксуємо реальний час активності користувача
    await db.touchUserPresence(current.id).catch(() => {});

    const body = await request.json();

    // Підтримка пакетного додавання (ранковий список задач)
    if (Array.isArray(body?.tasks)) {
      const inputs: CreateTaskInput[] = [];
      for (const item of body.tasks) {
        const title = String(item?.title ?? "").trim();
        if (!title) continue;
        const department = isValidDepartment(String(item?.department ?? ""))
          ? item.department
          : current.department;
        const assignedTo =
          typeof item?.assigned_to === "string" && item.assigned_to
            ? item.assigned_to
            : current.id;
        inputs.push({
          title,
          description: String(item?.description ?? "").trim(),
          department,
          priority: item?.priority === "urgent" ? "urgent" : "normal",
          created_by: current.id,
          assigned_to: assignedTo,
          source_task_id: item?.source_task_id || null,
        });
      }

      if (inputs.length === 0) {
        return NextResponse.json(
          { error: "Додайте хоча б одну задачу" },
          { status: 400 }
        );
      }

      const created = await db.createTasks(inputs);

      // Записати в журнал активності + сповістити, якщо призначено іншому
      await Promise.all(
        created.map(async (task) => {
          await db.createActivityLog({
            action: "created",
            task_id: task.id,
            task_title: task.title,
            department: task.department,
            actor_id: current.id,
            actor_name: current.full_name,
            details: `Виконавець: ${task.assignee_name}`,
          });
          if (task.assigned_to !== current.id) {
            await notifyTaskAssigned({
              recipientUserId: task.assigned_to,
              senderName: current.full_name,
              senderDepartment: current.department,
              taskId: task.id,
              taskTitle: task.title,
              taskDepartment: task.department,
              isUrgent: task.priority === "urgent",
            });
          }
        })
      );

      return NextResponse.json({ tasks: created }, { status: 201 });
    }

    // Створення задачі для одного або декількох працівників одночасно
    const title = String(body?.title ?? "").trim();
    if (!title) {
      return NextResponse.json(
        { error: "Введіть назву задачі" },
        { status: 400 }
      );
    }

    const dueAt =
      typeof body?.due_at === "string" && body.due_at.trim()
        ? new Date(body.due_at).toISOString()
        : null;

    const rawAssigneeIds: string[] = Array.isArray(body?.assigned_to_ids)
      ? Array.from(
          new Set(
            body.assigned_to_ids
              .map((v: unknown) => String(v ?? "").trim())
              .filter(Boolean)
          )
        )
      : [];

    if (rawAssigneeIds.length > 1) {
      const allUsers = await db.listUsers();
      const userMap = new Map(allUsers.map((u) => [u.id, u]));
      const explicitDept =
        typeof body?.department === "string" &&
        isValidDepartment(body.department)
          ? body.department
          : null;

      const allShareExplicitDept =
        explicitDept !== null &&
        rawAssigneeIds.every((uid) => {
          const u = userMap.get(uid);
          return u ? userHasDepartment(u, explicitDept) : false;
        });

      const multiInputs: CreateTaskInput[] = rawAssigneeIds.map((uid) => {
        const targetUser = userMap.get(uid);
        const taskDept =
          allShareExplicitDept && explicitDept
            ? explicitDept
            : targetUser?.department ?? explicitDept ?? current.department;

        return {
          title,
          description: String(body?.description ?? "").trim(),
          department: taskDept,
          priority: body?.priority === "urgent" ? "urgent" : "normal",
          created_by: current.id,
          assigned_to: uid,
          source_task_id: body?.source_task_id || null,
          due_at: dueAt,
        };
      });

      const createdList = await db.createTasks(multiInputs);

      await Promise.all(
        createdList.map(async (task) => {
          await db.createActivityLog({
            action: "created",
            task_id: task.id,
            task_title: task.title,
            department: task.department,
            actor_id: current.id,
            actor_name: current.full_name,
            details: `Виконавець: ${task.assignee_name}${task.priority === "urgent" ? " · Терміново" : ""}`,
          });
          if (task.assigned_to !== current.id) {
            await notifyTaskAssigned({
              recipientUserId: task.assigned_to,
              senderName: current.full_name,
              senderDepartment: current.department,
              taskId: task.id,
              taskTitle: task.title,
              taskDepartment: task.department,
              isUrgent: task.priority === "urgent",
            });
          }
        })
      );

      return NextResponse.json(
        {
          tasks: createdList,
          task: createdList[0],
          count: createdList.length,
        },
        { status: 201 }
      );
    }

    const assignedTo =
      rawAssigneeIds.length === 1
        ? rawAssigneeIds[0]
        : typeof body?.assigned_to === "string" && body.assigned_to
          ? body.assigned_to
          : current.id;

    let department = current.department;
    if (typeof body?.department === "string" && isValidDepartment(body.department)) {
      department = body.department;
    } else if (assignedTo !== current.id) {
      const assignee = await db.getUserById(assignedTo);
      if (assignee) department = assignee.department;
    }

    const [created] = await db.createTasks([
      {
        title,
        description: String(body?.description ?? "").trim(),
        department,
        priority: body?.priority === "urgent" ? "urgent" : "normal",
        created_by: current.id,
        assigned_to: assignedTo,
        source_task_id: body?.source_task_id || null,
        due_at: dueAt,
      },
    ]);

    await db.createActivityLog({
      action: "created",
      task_id: created.id,
      task_title: created.title,
      department: created.department,
      actor_id: current.id,
      actor_name: current.full_name,
      details: `Виконавець: ${created.assignee_name}${created.priority === "urgent" ? " · Терміново" : ""}`,
    });

    let notifyResult = null;
    if (created.assigned_to !== current.id) {
      notifyResult = await notifyTaskAssigned({
        recipientUserId: created.assigned_to,
        senderName: current.full_name,
        senderDepartment: current.department,
        taskId: created.id,
        taskTitle: created.title,
        taskDepartment: created.department,
        isUrgent: created.priority === "urgent",
      });
    }

    return NextResponse.json(
      { task: created, notified: notifyResult },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/tasks error:", err);
    return NextResponse.json(
      { error: "Не вдалося створити задачу" },
      { status: 500 }
    );
  }
}
