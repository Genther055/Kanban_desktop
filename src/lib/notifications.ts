import webpush from "web-push";
import { db } from "./db";
import { DEPARTMENT_MAP, DepartmentId } from "./types";
import type { PowerScheduleResponse } from "./power";

let vapidInitialized = false;

function ensureVapid(): boolean {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  const rawSubject = process.env.VAPID_SUBJECT?.trim() || "";
  // Apple Web Push (iOS) суворо перевіряє subject — уникаємо .local
  const subject =
    rawSubject && !rawSubject.endsWith(".local")
      ? rawSubject
      : "https://kanban-desktop.vercel.app";
  if (!pub || !priv) return false;
  if (!vapidInitialized) {
    webpush.setVapidDetails(subject, pub, priv);
    vapidInitialized = true;
  }
  return true;
}

export interface NotifyTaskAssignedParams {
  recipientUserId: string;
  senderName: string;
  senderDepartment: DepartmentId;
  taskId: string;
  taskTitle: string;
  taskDepartment: DepartmentId;
  isUrgent?: boolean;
}

export async function notifyTaskAssigned(
  params: NotifyTaskAssignedParams
): Promise<{ inApp: boolean; pushSent: number; telegramSent: boolean }> {
  const deptName = DEPARTMENT_MAP[params.taskDepartment]?.name ?? params.taskDepartment;
  const senderDeptName =
    DEPARTMENT_MAP[params.senderDepartment]?.name ?? params.senderDepartment;
  const prefix = params.isUrgent ? "🔥 ТЕРМІНОВО: " : "📌 Нова задача: ";
  const title = `${prefix}${params.senderName} (${senderDeptName})`;
  const body = `[${deptName}] ${params.taskTitle}`;

  // 1. In-app notification
  await db.createNotification({
    user_id: params.recipientUserId,
    task_id: params.taskId,
    title,
    body,
  });

  // 2. Web Push (PWA)
  let pushSent = 0;
  if (ensureVapid()) {
    const subs = await db.getPushSubscriptionsForUser(params.recipientUserId);
    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            JSON.stringify({
              title,
              body,
              url: `/?dept=${params.taskDepartment}`,
              taskId: params.taskId,
            })
          );
          pushSent++;
        } catch (err: unknown) {
          const statusCode =
            typeof err === "object" && err !== null && "statusCode" in err
              ? (err as { statusCode?: number }).statusCode
              : undefined;
          if (statusCode === 404 || statusCode === 410) {
            await db.removePushSubscription(sub.endpoint);
          }
        }
      })
    );
  }

  // 3. Telegram Bot notification (optional)
  let telegramSent = false;
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (botToken) {
    const recipient = await db.getUserById(params.recipientUserId);
    if (recipient?.telegram_chat_id) {
      telegramSent = await sendTelegramMessage(
        botToken,
        recipient.telegram_chat_id,
        `${title}\n\n<b>${escapeHtml(params.taskTitle)}</b>\nВідділ: ${escapeHtml(deptName)}`
      );
    }
  }

  return { inApp: true, pushSent, telegramSent };
}

export async function notifyAdminsSupportTicket(params: {
  senderId: string;
  senderName: string;
  senderDepartment: DepartmentId;
  message: string;
}): Promise<void> {
  const allUsers = await db.listUsers();
  const admins = allUsers.filter(
    (u) => u.is_active && u.role === "admin" && u.id !== params.senderId
  );
  const deptName =
    DEPARTMENT_MAP[params.senderDepartment]?.name ?? params.senderDepartment;
  const title = `🛠 Техпідтримка: ${params.senderName} (${deptName})`;
  const body =
    params.message.length > 140
      ? `${params.message.slice(0, 140)}...`
      : params.message;

  const vapidReady = ensureVapid();

  await Promise.all(
    admins.map(async (admin) => {
      await db.createNotification({
        user_id: admin.id,
        task_id: null,
        title,
        body,
      });

      if (vapidReady) {
        const subs = await db.getPushSubscriptionsForUser(admin.id);
        await Promise.all(
          subs.map(async (sub) => {
            try {
              await webpush.sendNotification(
                {
                  endpoint: sub.endpoint,
                  keys: { p256dh: sub.p256dh, auth: sub.auth },
                },
                JSON.stringify({ title, body, url: "/" })
              );
            } catch {
              // ignore
            }
          })
        );
      }
    })
  );
}

export async function notifyChatMessage(params: {
  senderId: string;
  senderName: string;
  senderRole: "admin" | "employee";
  senderDepartment: DepartmentId;
  threadUserId: string;
  text: string;
}): Promise<void> {
  const vapidReady = ensureVapid();
  const preview =
    params.text.length > 140 ? `${params.text.slice(0, 140)}...` : params.text;

  if (params.senderRole !== "admin") {
    // Працівник написав адміністраторам
    const allUsers = await db.listUsers();
    const admins = allUsers.filter(
      (u) => u.is_active && u.role === "admin" && u.id !== params.senderId
    );
    const deptName =
      DEPARTMENT_MAP[params.senderDepartment]?.name ?? params.senderDepartment;
    const title = `💬 Повідомлення: ${params.senderName} (${deptName})`;

    await Promise.all(
      admins.map(async (admin) => {
        await db.createNotification({
          user_id: admin.id,
          task_id: null,
          title,
          body: preview,
        });

        if (vapidReady) {
          const subs = await db.getPushSubscriptionsForUser(admin.id);
          await Promise.all(
            subs.map(async (sub) => {
              try {
                await webpush.sendNotification(
                  {
                    endpoint: sub.endpoint,
                    keys: { p256dh: sub.p256dh, auth: sub.auth },
                  },
                  JSON.stringify({
                    title,
                    body: preview,
                    url: `/?chat=${params.threadUserId}`,
                  })
                );
              } catch (err: unknown) {
                const statusCode =
                  typeof err === "object" &&
                  err !== null &&
                  "statusCode" in err
                    ? (err as { statusCode?: number }).statusCode
                    : undefined;
                if (statusCode === 404 || statusCode === 410) {
                  await db.removePushSubscription(sub.endpoint);
                }
              }
            })
          );
        }
      })
    );
  } else {
    // Адміністратор відповів працівнику
    if (params.threadUserId === params.senderId) return;
    const title = `💬 Адміністратор (${params.senderName})`;

    await db.createNotification({
      user_id: params.threadUserId,
      task_id: null,
      title,
      body: preview,
    });

    if (vapidReady) {
      const subs = await db.getPushSubscriptionsForUser(params.threadUserId);
      await Promise.all(
        subs.map(async (sub) => {
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: { p256dh: sub.p256dh, auth: sub.auth },
              },
              JSON.stringify({
                title,
                body: preview,
                url: "/?chat=open",
              })
            );
          } catch (err: unknown) {
            const statusCode =
              typeof err === "object" && err !== null && "statusCode" in err
                ? (err as { statusCode?: number }).statusCode
                : undefined;
            if (statusCode === 404 || statusCode === 410) {
              await db.removePushSubscription(sub.endpoint);
            }
          }
        })
      );
    }
  }
}

export async function sendTestNotification(userId: string): Promise<{
  pushSent: number;
  subscriptionsFound: number;
  lastError: string | null;
  telegramSent: boolean;
  vapidConfigured: boolean;
  telegramConfigured: boolean;
}> {
  const vapidConfigured = ensureVapid();
  let pushSent = 0;
  let subscriptionsFound = 0;
  let lastError: string | null = null;

  if (vapidConfigured) {
    const subs = await db.getPushSubscriptionsForUser(userId);
    subscriptionsFound = subs.length;
    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            JSON.stringify({
              title: "✅ Тест сповіщення",
              body: "Push-сповіщення працюють коректно!",
              url: "/",
            })
          );
          pushSent++;
        } catch (err: unknown) {
          const statusCode =
            typeof err === "object" && err !== null && "statusCode" in err
              ? (err as { statusCode?: number }).statusCode
              : undefined;
          const msg =
            err instanceof Error ? err.message : "Помилка відправки push";
          lastError = statusCode ? `HTTP ${statusCode}: ${msg}` : msg;
          if (statusCode === 404 || statusCode === 410) {
            await db.removePushSubscription(sub.endpoint);
          }
        }
      })
    );
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const telegramConfigured = Boolean(botToken);
  let telegramSent = false;
  if (botToken) {
    const user = await db.getUserById(userId);
    if (user?.telegram_chat_id) {
      telegramSent = await sendTelegramMessage(
        botToken,
        user.telegram_chat_id,
        "✅ <b>Тест сповіщення</b>\nКанбан-дошка підключена! Ви будете отримувати сюди нові задачі."
      );
    }
  }

  return {
    pushSent,
    subscriptionsFound,
    lastError,
    telegramSent,
    vapidConfigured,
    telegramConfigured,
  };
}

/**
 * Перевіряє, чи до вимкнення або увімкнення світла залишилось 10–15 хв (вікно 5–15 хв),
 * і одноразово розсилає Push + внутрішнє сповіщення всім активним працівникам.
 */
export async function notifyTaskComment(params: {
  recipientUserId: string;
  taskId: string;
  taskTitle: string;
  senderName: string;
  text: string;
}): Promise<void> {
  const title = `💬 ${params.senderName} у задачі «${params.taskTitle}»`;
  const preview =
    params.text.length > 140 ? `${params.text.slice(0, 140)}...` : params.text;

  await db.createNotification({
    user_id: params.recipientUserId,
    task_id: params.taskId,
    title,
    body: preview,
  });

  if (ensureVapid()) {
    const subs = await db.getPushSubscriptionsForUser(params.recipientUserId);
    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            JSON.stringify({
              title,
              body: preview,
              url: `/?task=${params.taskId}`,
            })
          );
        } catch (err) {
          console.error("WebPush error (task comment):", err);
        }
      })
    );
  }
}

export async function checkAndBroadcastPowerAlert(
  schedule: PowerScheduleResponse
): Promise<{
  triggered: boolean;
  pushSent: number;
  inAppSent: number;
  eventKey?: string;
}> {
  const { nextChangeMinutes, nextChangeTime, nextChangeType, nextEventKey } =
    schedule;
  // Тихі години: не надсилати сповіщення про світло з 20:00 до 08:00
  if (schedule.currentHour >= 20 || schedule.currentHour < 8) {
    return { triggered: false, pushSent: 0, inAppSent: 0 };
  }
  if (
    nextChangeMinutes === null ||
    !nextChangeTime ||
    !nextChangeType ||
    !nextEventKey
  ) {
    return { triggered: false, pushSent: 0, inAppSent: 0 };
  }

  // Вікно сповіщення: від 5 до 15 хвилин до зміни (ідеально потрапляє в 10–15 хв)
  if (nextChangeMinutes < 5 || nextChangeMinutes > 15) {
    return { triggered: false, pushSent: 0, inAppSent: 0 };
  }

  const alreadySent = await db.hasPowerAlertSent(nextEventKey);
  if (alreadySent) {
    return {
      triggered: false,
      pushSent: 0,
      inAppSent: 0,
      eventKey: nextEventKey,
    };
  }

  const allUsers = await db.listUsers();
  const activeUsers = allUsers.filter((u) => u.is_active);
  if (activeUsers.length === 0) {
    return { triggered: false, pushSent: 0, inAppSent: 0 };
  }

  const systemActor =
    activeUsers.find((u) => u.role === "admin") ?? activeUsers[0];
  await db.markPowerAlertSent(nextEventKey, {
    id: systemActor.id,
    full_name: systemActor.full_name,
    department: systemActor.department,
  });

  const isOff = nextChangeType === "off";
  const title = isOff
    ? `⚡ Через ${nextChangeMinutes} хв вимкнення світла (о ${nextChangeTime})`
    : `💡 Через ${nextChangeMinutes} хв увімкнення світла (о ${nextChangeTime})`;
  const body = isOff
    ? `Черга ${schedule.queue} · Збережіть роботу та завершіть термінові дії.`
    : `Черга ${schedule.queue} · Незабаром подадуть електроенергію.`;

  // 1. Внутрішні сповіщення для всіх активних користувачів
  let inAppSent = 0;
  await Promise.all(
    activeUsers.map(async (u) => {
      try {
        await db.createNotification({
          user_id: u.id,
          task_id: null,
          title,
          body,
        });
        inAppSent++;
      } catch {
        // ignore individual errors
      }
    })
  );

  // 2. Push-сповіщення на всі підключені телефони (iPhone + Android)
  let pushSent = 0;
  if (ensureVapid()) {
    const subs = await db.listAllPushSubscriptions();
    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            JSON.stringify({
              title,
              body,
              url: "/",
              tag: `power-${nextEventKey}`,
            })
          );
          pushSent++;
        } catch (err: unknown) {
          const statusCode =
            typeof err === "object" && err !== null && "statusCode" in err
              ? (err as { statusCode?: number }).statusCode
              : undefined;
          if (statusCode === 404 || statusCode === 410) {
            await db.removePushSubscription(sub.endpoint);
          }
        }
      })
    );
  }

  return { triggered: true, pushSent, inAppSent, eventKey: nextEventKey };
}

async function sendTelegramMessage(
  botToken: string,
  chatId: string,
  htmlText: string
): Promise<boolean> {
  try {
    const res = await fetch(
      `https://api.telegram.org/bot${botToken}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: htmlText,
          parse_mode: "HTML",
        }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
