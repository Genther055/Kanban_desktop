import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { CreateTaskInput, db } from "@/lib/db";
import { notifyTaskAssigned } from "@/lib/notifications";
import {
  getUserDepartments,
  isValidDepartment,
  TaskChainState,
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
      (t) =>
        allowedDepts.has(t.department) ||
        t.created_by === current.id ||
        t.assigned_to === current.id ||
        Boolean(t.assignee_ids?.includes(current.id)) ||
        Boolean(t.chain?.steps.some((s) => s.user_id === current.id))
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

    const isOrder = body?.is_order === true;
    const orderNumber = isOrder ? String(body?.order_number ?? "").trim() || null : null;
    const orderQty = isOrder ? String(body?.order_qty ?? "").trim() || null : null;

    const isChainModeEarly = body?.assignment_mode === "chain";
    const parsedAssigneeIds: string[] = Array.isArray(body?.assigned_to_ids)
      ? body.assigned_to_ids
          .map((v: unknown) => String(v ?? "").trim())
          .filter(Boolean)
      : [];
    const rawAssigneeIds: string[] = isChainModeEarly
      ? parsedAssigneeIds
      : Array.from(new Set(parsedAssigneeIds));

    if (rawAssigneeIds.length > 1) {
      const allUsers = await db.listUsers();
      const userMap = new Map(allUsers.map((u) => [u.id, u]));
      const primaryAssigneeId = rawAssigneeIds[0];
      const extraAssigneeIds = rawAssigneeIds.slice(1);
      const primaryUser = userMap.get(primaryAssigneeId);
      const explicitDept =
        typeof body?.department === "string" &&
        isValidDepartment(body.department)
          ? body.department
          : null;
      const taskDept =
        primaryUser?.department ?? explicitDept ?? current.department;

      const isChainMode = body?.assignment_mode === "chain";

      if (isChainMode) {
        const rawNotes: Record<string, string> =
          body?.chain_notes && typeof body.chain_notes === "object"
            ? body.chain_notes
            : {};
        const chainSteps = rawAssigneeIds.map((uid, idx) => {
          const u = userMap.get(uid);
          const stepNote = String(rawNotes[String(idx)] ?? rawNotes[uid] ?? "").trim();
          return {
            user_id: uid,
            user_name: u?.full_name ?? "Невідомо",
            department: u?.department ?? explicitDept ?? current.department,
            status: (idx === 0 ? "active" : "pending") as
              | "active"
              | "pending"
              | "done",
            note: stepNote || null,
            started_at: null,
            completed_at: null,
          };
        });
        const chainState: TaskChainState = {
          steps: chainSteps,
          current_index: 0,
          ...(isOrder
            ? {
                is_order: true,
                order_number: orderNumber,
                order_qty: orderQty,
              }
            : {}),
        };

        const [created] = await db.createTasks([
          {
            title,
            description: String(body?.description ?? "").trim(),
            department: chainSteps[0].department,
            priority: body?.priority === "urgent" ? "urgent" : "normal",
            created_by: current.id,
            assigned_to: chainSteps[0].user_id,
            source_task_id: body?.source_task_id || null,
            due_at: dueAt,
          },
        ]);

        await db.saveTaskChainState(
          created.id,
          created.department,
          { id: current.id, full_name: current.full_name },
          chainState
        );

        await db.createActivityLog({
          action: "created",
          task_id: created.id,
          task_title: created.title,
          department: created.department,
          actor_id: current.id,
          actor_name: current.full_name,
          details: `Ланцюжок: ${chainSteps.map((s, i) => `${i + 1}. ${s.user_name}`).join(" → ")}`,
        });

        if (chainSteps[0].user_id !== current.id) {
          await notifyTaskAssigned({
            recipientUserId: chainSteps[0].user_id,
            senderName: current.full_name,
            senderDepartment: current.department,
            taskId: created.id,
            taskTitle: `1/${chainSteps.length}: ${created.title}`,
            taskDepartment: chainSteps[0].department,
            isUrgent: created.priority === "urgent",
          });
        }

        return NextResponse.json(
          {
            task: { ...created, chain: chainState },
            tasks: [{ ...created, chain: chainState }],
            count: 1,
          },
          { status: 201 }
        );
      }

      // Варіант А: створюємо 1 спільну картку, щоб не було дублів на дошці
      const [created] = await db.createTasks([
        {
          title,
          description: String(body?.description ?? "").trim(),
          department: taskDept,
          priority: body?.priority === "urgent" ? "urgent" : "normal",
          created_by: current.id,
          assigned_to: primaryAssigneeId,
          source_task_id: body?.source_task_id || null,
          due_at: dueAt,
        },
      ]);

      await db.saveTaskExtraAssignees(
        created.id,
        created.department,
        { id: current.id, full_name: current.full_name },
        extraAssigneeIds
      );

      const allAssigneeNames = rawAssigneeIds.map(
        (id) => userMap.get(id)?.full_name ?? "Невідомо"
      );

      await db.createActivityLog({
        action: "created",
        task_id: created.id,
        task_title: created.title,
        department: created.department,
        actor_id: current.id,
        actor_name: current.full_name,
        details: `Виконавці: ${allAssigneeNames.join(", ")}${created.priority === "urgent" ? " · Терміново" : ""}`,
      });

      await Promise.all(
        rawAssigneeIds
          .filter((uid) => uid !== current.id)
          .map((uid) =>
            notifyTaskAssigned({
              recipientUserId: uid,
              senderName: current.full_name,
              senderDepartment: current.department,
              taskId: created.id,
              taskTitle: created.title,
              taskDepartment: created.department,
              isUrgent: created.priority === "urgent",
            })
          )
      );

      return NextResponse.json(
        {
          task: {
            ...created,
            assignee_ids: rawAssigneeIds,
            assignee_names: allAssigneeNames,
          },
          tasks: [
            {
              ...created,
              assignee_ids: rawAssigneeIds,
              assignee_names: allAssigneeNames,
            },
          ],
          count: 1,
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
