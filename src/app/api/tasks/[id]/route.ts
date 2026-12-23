import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db, UpdateTaskInput } from "@/lib/db";
import { notifyTaskAssigned } from "@/lib/notifications";
import {
  DEPARTMENT_MAP,
  isValidDepartment,
  isValidStatus,
  TaskPauseState,
  TaskStatus,
  userHasDepartment,
} from "@/lib/types";
import { formatTimeShort } from "@/lib/time";

const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "Виконати",
  in_progress: "В роботі",
  done: "Готово",
};

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const current = await getCurrentUser();
    if (!current) {
      return NextResponse.json({ error: "Не авторизовано" }, { status: 401 });
    }

    await db.touchUserPresence(current.id).catch(() => {});

    const { id } = await context.params;
    const existing = await db.getTaskById(id);
    if (!existing) {
      return NextResponse.json(
        { error: "Задачу не знайдено" },
        { status: 404 }
      );
    }

    const body = await request.json();

    // Окрема фіксація реального перегляду задачі виконавцем (✓✓)
    if (body.mark_seen === true) {
      if (existing.assigned_to === current.id && !existing.seen_at) {
        const updated = await db.updateTask(id, {
          seen_at: new Date().toISOString(),
        });
        return NextResponse.json({ task: updated });
      }
      const all = await db.listTasks({ department: existing.department });
      const currentTask = all.find((t) => t.id === id) ?? null;
      return NextResponse.json({ task: currentTask });
    }

    // Пауза, продовження роботи або коригування часу продовження після паузи
    if (
      body.pause_action === "pause" ||
      body.pause_action === "resume" ||
      body.pause_action === "adjust_resume"
    ) {
      const nowIso = new Date().toISOString();
      const nowMs = Date.now();
      const actor = { id: current.id, full_name: current.full_name };

      if (body.pause_action === "pause") {
        if (existing.status !== "in_progress") {
          return NextResponse.json(
            { error: "Поставити на паузу можна лише задачу в роботі" },
            { status: 400 }
          );
        }
        if (!existing.paused_at) {
          const nextPauseState: TaskPauseState = {
            paused_at: nowIso,
            paused_total_ms: existing.paused_total_ms || 0,
            last_paused_at: nowIso,
            last_resumed_at: null,
          };
          await db.saveTaskPauseState(
            id,
            existing.department,
            actor,
            nextPauseState
          );
          await db.createActivityLog({
            action: "moved",
            task_id: existing.id,
            task_title: existing.title,
            department: existing.department,
            actor_id: current.id,
            actor_name: current.full_name,
            details: `В роботі → На паузі (${formatTimeShort(nowIso)})`,
          });
        }
        const all = await db.listTasks({ department: existing.department });
        return NextResponse.json({
          task: all.find((t) => t.id === id) ?? null,
        });
      }

      if (body.pause_action === "resume") {
        if (!existing.paused_at) {
          const all = await db.listTasks({ department: existing.department });
          return NextResponse.json({
            task: all.find((t) => t.id === id) ?? null,
          });
        }
        const pausedAtMs = new Date(existing.paused_at).getTime();
        let resumedMs = nowMs;
        let hasCustomTime = false;
        if (typeof body.resumed_at === "string" && body.resumed_at.trim()) {
          const parsed = new Date(body.resumed_at).getTime();
          if (!Number.isNaN(parsed)) {
            resumedMs = Math.min(nowMs, Math.max(pausedAtMs, parsed));
            hasCustomTime = true;
          }
        }
        const resumedIso = new Date(resumedMs).toISOString();
        const addedMs = Math.max(0, resumedMs - pausedAtMs);
        const nextPauseState: TaskPauseState = {
          paused_at: null,
          paused_total_ms: (existing.paused_total_ms || 0) + addedMs,
          last_paused_at: existing.paused_at,
          last_resumed_at: resumedIso,
        };
        await db.saveTaskPauseState(
          id,
          existing.department,
          actor,
          nextPauseState
        );
        await db.createActivityLog({
          action: "moved",
          task_id: existing.id,
          task_title: existing.title,
          department: existing.department,
          actor_id: current.id,
          actor_name: current.full_name,
          details: hasCustomTime
            ? `На паузі → Продовжено (вказано час продовження: ${formatTimeShort(resumedIso)})`
            : `На паузі → Продовжено (${formatTimeShort(resumedIso)})`,
        });
        const all = await db.listTasks({ department: existing.department });
        return NextResponse.json({
          task: all.find((t) => t.id === id) ?? null,
        });
      }

      if (body.pause_action === "adjust_resume") {
        if (
          !existing.last_paused_at ||
          !existing.last_resumed_at ||
          typeof body.resumed_at !== "string" ||
          !body.resumed_at.trim()
        ) {
          return NextResponse.json(
            { error: "Немає завершеної паузи для зміни часу продовження" },
            { status: 400 }
          );
        }
        const parsed = new Date(body.resumed_at).getTime();
        if (Number.isNaN(parsed)) {
          return NextResponse.json(
            { error: "Некоректний час продовження" },
            { status: 400 }
          );
        }
        const lastPausedMs = new Date(existing.last_paused_at).getTime();
        const oldResumedMs = new Date(existing.last_resumed_at).getTime();
        const maxMs = existing.completed_at
          ? new Date(existing.completed_at).getTime()
          : nowMs;
        const newResumedMs = Math.min(maxMs, Math.max(lastPausedMs, parsed));
        const newResumedIso = new Date(newResumedMs).toISOString();

        const oldSpan = Math.max(0, oldResumedMs - lastPausedMs);
        const newSpan = Math.max(0, newResumedMs - lastPausedMs);
        const newTotal = Math.max(
          0,
          (existing.paused_total_ms || 0) - oldSpan + newSpan
        );

        const nextPauseState: TaskPauseState = {
          paused_at: existing.paused_at ?? null,
          paused_total_ms: newTotal,
          last_paused_at: existing.last_paused_at,
          last_resumed_at: newResumedIso,
        };
        await db.saveTaskPauseState(
          id,
          existing.department,
          actor,
          nextPauseState
        );
        await db.createActivityLog({
          action: "moved",
          task_id: existing.id,
          task_title: existing.title,
          department: existing.department,
          actor_id: current.id,
          actor_name: current.full_name,
          details: `Скориговано час продовження після паузи: ${formatTimeShort(existing.last_resumed_at)} → ${formatTimeShort(newResumedIso)}`,
        });
        const all = await db.listTasks({ department: existing.department });
        return NextResponse.json({
          task: all.find((t) => t.id === id) ?? null,
        });
      }
    }

    // Ручна позначка готовності етапу ланцюжка автором задачі або адміном (із записом у журнал активності)
    if (typeof body.chain_complete_step === "number") {
      if (current.role !== "admin" && existing.created_by !== current.id) {
        return NextResponse.json(
          { error: "Позначати етап вручну може лише автор задачі або адмін" },
          { status: 403 }
        );
      }
      const chainMap = await db.getChainStatesMap().catch(() => null);
      const chain = chainMap?.get(id);
      const stepIdx = body.chain_complete_step;
      if (!chain || stepIdx < 0 || stepIdx >= chain.steps.length) {
        return NextResponse.json(
          { error: "Етап ланцюжка не знайдено" },
          { status: 404 }
        );
      }
      const targetStep = chain.steps[stepIdx];
      if (targetStep.status === "done") {
        const all = await db.listTasks({ department: existing.department });
        return NextResponse.json({
          task: all.find((t) => t.id === id) ?? null,
        });
      }

      const nowIso = new Date().toISOString();
      const updatedSteps = chain.steps.map((s, idx) =>
        idx === stepIdx
          ? {
              ...s,
              status: "done" as const,
              started_at: s.started_at || nowIso,
              completed_at: nowIso,
            }
          : s
      );

      await db.createActivityLog({
        action: "moved",
        task_id: id,
        task_title: existing.title,
        department: targetStep.department,
        actor_id: current.id,
        actor_name: current.full_name,
        details: `Крок ${stepIdx + 1} (${targetStep.user_name}) позначено готовим вручну (${current.full_name})`,
      });

      const nextPendingIdx = updatedSteps.findIndex((s) => s.status !== "done");
      if (nextPendingIdx !== -1) {
        if (updatedSteps[nextPendingIdx].status === "pending") {
          updatedSteps[nextPendingIdx] = {
            ...updatedSteps[nextPendingIdx],
            status: "active" as const,
            started_at: null,
            completed_at: null,
          };
        }
        const nextStep = updatedSteps[nextPendingIdx];
        const nextChain = { steps: updatedSteps, current_index: nextPendingIdx };

        await db.saveTaskChainState(
          id,
          nextStep.department,
          { id: current.id, full_name: current.full_name },
          nextChain
        );

        const taskUpdates: UpdateTaskInput = {};
        if (stepIdx === chain.current_index) {
          taskUpdates.status = "todo";
          taskUpdates.assigned_to = nextStep.user_id;
          taskUpdates.department = nextStep.department;
          taskUpdates.started_at = null;
          taskUpdates.completed_at = null;
          taskUpdates.seen_at = null;

          if (nextStep.user_id !== current.id) {
            await notifyTaskAssigned({
              recipientUserId: nextStep.user_id,
              senderName: current.full_name,
              senderDepartment: current.department,
              taskId: id,
              taskTitle: `${nextPendingIdx + 1}/${updatedSteps.length}: ${existing.title}`,
              taskDepartment: nextStep.department,
              isUrgent: existing.priority === "urgent",
            });
          }
        }

        const updated =
          Object.keys(taskUpdates).length > 0
            ? await db.updateTask(id, taskUpdates)
            : null;
        if (updated) {
          return NextResponse.json({
            task: { ...updated, chain: nextChain },
            chainForwarded: stepIdx === chain.current_index,
            nextAssigneeName: nextStep.user_name,
          });
        }
        const all = await db.listTasks({ department: existing.department });
        return NextResponse.json({
          task: all.find((t) => t.id === id) ?? null,
        });
      } else {
        const finalChain = {
          steps: updatedSteps,
          current_index: updatedSteps.length,
        };
        await db.saveTaskChainState(
          id,
          existing.department,
          { id: current.id, full_name: current.full_name },
          finalChain
        );
        const completed = await db.updateTask(id, {
          status: "done",
          started_at: existing.started_at || nowIso,
          completed_at: nowIso,
        });
        return NextResponse.json({
          task: completed ? { ...completed, chain: finalChain } : null,
        });
      }
    }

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
    if (body.due_at === null || body.due_at === "") {
      updates.due_at = null;
    } else if (typeof body.due_at === "string" && body.due_at.trim()) {
      const parsedDue = new Date(body.due_at);
      if (!Number.isNaN(parsedDue.getTime())) {
        updates.due_at = parsedDue.toISOString();
      }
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
      // Якщо задача була на паузі в момент переміщення у «Готово» або «Виконати» — закриваємо паузу
      if (
        existing.paused_at &&
        (body.status === "done" || body.status === "todo")
      ) {
        const pausedAtMs = new Date(existing.paused_at).getTime();
        const addedMs = Math.max(0, new Date(now).getTime() - pausedAtMs);
        await db.saveTaskPauseState(
          id,
          existing.department,
          { id: current.id, full_name: current.full_name },
          {
            paused_at: null,
            paused_total_ms: (existing.paused_total_ms || 0) + addedMs,
            last_paused_at: existing.paused_at,
            last_resumed_at: now,
          }
        );
      }
      if (body.status === "todo") {
        updates.completed_at = null;
      } else if (body.status === "in_progress") {
        if (!existing.started_at) {
          updates.started_at = now;
        }
        if (!existing.seen_at && existing.assigned_to === current.id) {
          updates.seen_at = now;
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
          if (!existing.seen_at) {
            updates.seen_at = now;
          }
        }
      } else if (body.status === "done") {
        // Якщо задача є ланцюжком (1 → 2 → 3...) — автоматично передаємо наступному!
        const chainMap = await db.getChainStatesMap().catch(() => null);
        const chain = chainMap?.get(id);
        if (chain && chain.current_index < chain.steps.length) {
          const curStep = chain.steps[chain.current_index];
          const updatedSteps = chain.steps.map((s, idx) =>
            idx === chain.current_index
              ? {
                  ...s,
                  status: "done" as const,
                  started_at: s.started_at || existing.started_at || now,
                  completed_at: now,
                }
              : s
          );

          const nextIdx = chain.current_index + 1;
          if (nextIdx < updatedSteps.length) {
            updatedSteps[nextIdx] = {
              ...updatedSteps[nextIdx],
              status: "active" as const,
              started_at: null,
              completed_at: null,
            };
            const nextStep = updatedSteps[nextIdx];
            const nextChain = { steps: updatedSteps, current_index: nextIdx };

            await db.saveTaskChainState(
              id,
              nextStep.department,
              { id: current.id, full_name: current.full_name },
              nextChain
            );

            const forwarded = await db.updateTask(id, {
              status: "todo",
              assigned_to: nextStep.user_id,
              department: nextStep.department,
              started_at: null,
              completed_at: null,
              seen_at: null,
            });

            await db.createActivityLog({
              action: "moved",
              task_id: id,
              task_title: existing.title,
              department: nextStep.department,
              actor_id: current.id,
              actor_name: current.full_name,
              details: `Крок ${chain.current_index + 1} (${curStep.user_name}) виконано → передано: ${nextStep.user_name}`,
            });

            if (nextStep.user_id !== current.id) {
              await notifyTaskAssigned({
                recipientUserId: nextStep.user_id,
                senderName: current.full_name,
                senderDepartment: current.department,
                taskId: id,
                taskTitle: `${nextIdx + 1}/${updatedSteps.length}: ${existing.title}`,
                taskDepartment: nextStep.department,
                isUrgent: existing.priority === "urgent",
              });
            }

            return NextResponse.json({
              task: forwarded ? { ...forwarded, chain: nextChain } : null,
              chainForwarded: true,
              nextAssigneeName: nextStep.user_name,
            });
          } else {
            // Останній крок ланцюжка — завершуємо всю задачу!
            const finalChain = {
              steps: updatedSteps,
              current_index: updatedSteps.length,
            };
            await db.saveTaskChainState(
              id,
              existing.department,
              { id: current.id, full_name: current.full_name },
              finalChain
            );
          }
        }

        if (!existing.started_at) {
          updates.started_at = now;
        }
        if (!existing.seen_at && existing.assigned_to === current.id) {
          updates.seen_at = now;
        }
        // Не перезаписуємо час завершення, якщо картка вже була у «Готово»
        if (existing.status !== "done" || !existing.completed_at) {
          updates.completed_at = now;
        }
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

    // Запис у журнал активності
    if (updates.status && updates.status !== existing.status) {
      const claimedNote =
        updates.assigned_to === current.id && existing.assigned_to !== current.id
          ? ` (перехоплено в роботу)`
          : "";
      await db.createActivityLog({
        action: "moved",
        task_id: updated.id,
        task_title: updated.title,
        department: updated.department,
        actor_id: current.id,
        actor_name: current.full_name,
        details: `${STATUS_LABELS[existing.status]} → ${STATUS_LABELS[updates.status]}${claimedNote}`,
      });
    }

    // Точний журнал змін «Було → Стало» для назви, коментаря, виконавця, відділу, терміновості
    const changeParts: string[] = [];
    if (updates.title !== undefined && updates.title !== existing.title) {
      changeParts.push(`Назва: «${existing.title}» → «${updates.title}»`);
    }
    if (
      updates.description !== undefined &&
      existing.description.trim().length > 0 &&
      updates.description !== existing.description
    ) {
      changeParts.push(
        `Коментар: «${existing.description}» → «${updates.description || "видалено"}»`
      );
    }
    if (assigneeChanged) {
      const prevUser = await db.getUserById(existing.assigned_to);
      changeParts.push(
        `Виконавець: ${prevUser?.full_name ?? "Невідомо"} → ${updated.assignee_name}`
      );
    }
    if (
      updates.department !== undefined &&
      updates.department !== existing.department
    ) {
      const oldDept = DEPARTMENT_MAP[existing.department]?.name ?? existing.department;
      const newDept = DEPARTMENT_MAP[updates.department]?.name ?? updates.department;
      changeParts.push(`Відділ: ${oldDept} → ${newDept}`);
    }
    if (
      updates.priority !== undefined &&
      updates.priority !== existing.priority
    ) {
      const oldPrio = existing.priority === "urgent" ? "Термінова" : "Звичайна";
      const newPrio = updates.priority === "urgent" ? "Термінова" : "Звичайна";
      changeParts.push(`Пріоритет: ${oldPrio} → ${newPrio}`);
    }
    if (
      updates.due_at !== undefined &&
      existing.due_at &&
      updates.due_at !== existing.due_at
    ) {
      const fmt = (iso: string | null) =>
        iso
          ? new Date(iso).toLocaleString("uk-UA", {
              day: "2-digit",
              month: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            })
          : "прибрано";
      changeParts.push(`Дедлайн: ${fmt(existing.due_at)} → ${fmt(updates.due_at)}`);
    }

    if (changeParts.length > 0) {
      await db.createActivityLog({
        action: "edited",
        task_id: updated.id,
        task_title: updated.title,
        department: updated.department,
        actor_id: current.id,
        actor_name: current.full_name,
        details: changeParts.join(" · "),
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

    const allowedDept = userHasDepartment(current, existing.department);

    if (
      current.role !== "admin" &&
      !allowedDept &&
      existing.created_by !== current.id &&
      existing.assigned_to !== current.id
    ) {
      return NextResponse.json(
        { error: "Немає доступу для видалення цієї задачі" },
        { status: 403 }
      );
    }

    const assignee = await db.getUserById(existing.assigned_to);
    await db.createActivityLog({
      action: "deleted",
      task_id: existing.id,
      task_title: existing.title,
      department: existing.department,
      actor_id: current.id,
      actor_name: current.full_name,
      details: `Була в колонці «${STATUS_LABELS[existing.status]}» · Виконавець: ${assignee?.full_name ?? "Невідомо"}`,
    });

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
