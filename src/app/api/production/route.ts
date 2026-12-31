import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { SEED_EMPLOYEES } from "@/lib/seed-employees";
import {
  createInitialProductionState,
  getUnitPrice,
  OrderStatus,
  ProductionOrder,
  ProductionState,
} from "@/lib/production-types";

export const dynamic = "force-dynamic";

const STATE_SENTINEL = "__druc_state_v1__";
const LOCAL_FILE = path.join(process.cwd(), "data", "production_store.json");

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

async function loadState(): Promise<ProductionState> {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data } = await supabase
      .from("activity_logs")
      .select("id, details")
      .eq("task_title", STATE_SENTINEL)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (data?.details) {
      try {
        return JSON.parse(data.details) as ProductionState;
      } catch {
        return createInitialProductionState();
      }
    }
    return createInitialProductionState();
  }

  try {
    if (fs.existsSync(LOCAL_FILE)) {
      return JSON.parse(fs.readFileSync(LOCAL_FILE, "utf8")) as ProductionState;
    }
  } catch {
    // ignore
  }
  return createInitialProductionState();
}

async function saveState(
  state: ProductionState,
  actorId: string,
  actorName: string
): Promise<void> {
  const serialized = JSON.stringify(state);
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data: existing } = await supabase
      .from("activity_logs")
      .select("id")
      .eq("task_title", STATE_SENTINEL)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existing?.id) {
      await supabase
        .from("activity_logs")
        .update({ details: serialized })
        .eq("id", existing.id);
    } else {
      await supabase.from("activity_logs").insert({
        action: "created",
        task_id: null,
        task_title: STATE_SENTINEL,
        department: "managers",
        actor_id: actorId,
        actor_name: actorName,
        details: serialized,
      });
    }
    return;
  }

  const dir = path.dirname(LOCAL_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(LOCAL_FILE, serialized, "utf8");
}

function recalcOrderStatus(order: ProductionOrder, stats: ProductionState["statistics"]): OrderStatus {
  if (order.status === "completed" || order.status === "cancelled") {
    return order.status;
  }
  if (order.items.length === 0) return order.status;

  let anyDone = false;
  let allDone = true;

  for (const item of order.items) {
    const doneQty = stats
      .filter((s) => s.order_id === order.id && s.order_item_id === item.id)
      .reduce((acc, s) => acc + s.amount, 0);
    if (doneQty > 0) anyDone = true;
    if (doneQty < item.amount) allDone = false;
  }

  if (allDone && anyDone) return "done";
  if (anyDone) return "in_process";
  return "pending";
}

function kyivNowDateTime() {
  const now = new Date();
  const dateFmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Kyiv",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const timeFmt = new Intl.DateTimeFormat("uk-UA", {
    timeZone: "Europe/Kyiv",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
  return { date: dateFmt, time: timeFmt };
}

export async function GET() {
  const user = await getCurrentUser();
  const hasAccess =
    user &&
    (user.username === "it_dev" ||
      user.role === "admin" ||
      user.department === "technologist" ||
      user.department === "managers" ||
      user.department === "production");
  if (!hasAccess) {
    return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });
  }

  const [state, allUsers] = await Promise.all([loadState(), db.listUsers()]);
  const seedPosMap = new Map(SEED_EMPLOYEES.map((e) => [e.username, e.position]));
  const employees = allUsers
    .filter((u) => u.is_active)
    .map((u) => ({
      id: u.id,
      full_name: u.full_name,
      department: u.department,
      secondary_department: u.secondary_department ?? null,
      position: u.position || seedPosMap.get(u.username) || "",
      username: u.username,
      card_code: u.card_code ?? null,
    }));

  // Якщо для ІТ розробника ще не призначені категорії — даємо всі, щоб одразу бачити кабінет працівника
  if (!state.employee_categories[user.id]) {
    state.employee_categories[user.id] = state.categories.map((c) => c.id);
  }

  return NextResponse.json({ state, employees, currentUserId: user.id });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  const hasAccess =
    user &&
    (user.username === "it_dev" ||
      user.role === "admin" ||
      user.department === "technologist" ||
      user.department === "managers" ||
      user.department === "production");
  if (!hasAccess) {
    return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });
  }

  const body = (await request.json()) as Record<string, unknown>;
  const action = String(body.action || "");
  const state = await loadState();

  try {
    if (action === "log_work") {
      const orderId = String(body.order_id || "");
      const orderItemId = String(body.order_item_id || "");
      const amount = Math.floor(Number(body.amount || 0));
      const targetUserId = String(body.user_id || user.id);
      const targetUserName = String(body.user_name || user.full_name);

      const order = state.orders.find((o) => o.id === orderId);
      if (!order) {
        return NextResponse.json({ error: "Наряд не знайдено" }, { status: 404 });
      }
      const item = order.items.find((i) => i.id === orderItemId);
      if (!item) {
        return NextResponse.json({ error: "Операцію не знайдено" }, { status: 404 });
      }

      const alreadyDone = state.statistics
        .filter((s) => s.order_id === order.id && s.order_item_id === item.id)
        .reduce((acc, s) => acc + s.amount, 0);
      const remaining = Math.max(0, item.amount - alreadyDone);

      if (amount < 1) {
        return NextResponse.json(
          { error: "Вкажіть кількість більше 0" },
          { status: 400 }
        );
      }
      if (amount > remaining) {
        return NextResponse.json(
          { error: "Кількість перевищує плановий ліміт. Зверніться до технолога!" },
          { status: 400 }
        );
      }

      const earned = Math.round(amount * item.price * 100) / 100;
      const nowIso = new Date().toISOString();

      state.statistics.unshift({
        id: crypto.randomUUID(),
        user_id: targetUserId,
        user_name: targetUserName,
        order_id: order.id,
        order_name: order.name,
        order_item_id: item.id,
        service_id: item.service_id,
        service_name: item.service_name,
        amount,
        price: earned,
        date: nowIso,
      });

      state.logs.unshift({
        id: crypto.randomUUID(),
        user_name: targetUserName,
        order_name: order.name,
        service_name: item.service_name,
        amount_added: amount,
        price_earned: earned,
        date: nowIso,
      });

      order.status = recalcOrderStatus(order, state.statistics);
    } else if (action === "create_order") {
      const name = String(body.name || "").trim();
      const customer = String(body.customer || "").trim();
      const product = String(body.product || "").trim();
      const amount = Math.max(1, Math.floor(Number(body.amount || 1)));
      const date_start = String(body.date_start || kyivNowDateTime().date);
      const date_finish = String(body.date_finish || kyivNowDateTime().date);
      const position = Math.max(1, Math.floor(Number(body.position || 1)));
      const rawItems = Array.isArray(body.items) ? body.items : [];

      if (!name || !product) {
        return NextResponse.json(
          { error: "Вкажіть номер наряду та назву продукції" },
          { status: 400 }
        );
      }

      const allUsers = await db.listUsers();
      const userMap = new Map(allUsers.map((u) => [u.id, u.full_name]));
      const orderId = crypto.randomUUID();
      const items = rawItems
        .map((ri) => {
          const r = ri as {
            service_id?: string;
            custom_name?: string;
            amount?: number;
            assigned_user_ids?: string[];
          };
          const srv = state.services.find((s) => s.id === r.service_id);
          const customName = String(r.custom_name || "").trim();
          if (!srv && !customName) return null;
          const assignedIds = Array.isArray(r.assigned_user_ids)
            ? Array.from(new Set(r.assigned_user_ids.map(String).filter(Boolean)))
            : [];
          const assignedNames = assignedIds
            .map((id) => userMap.get(id))
            .filter((n): n is string => Boolean(n));
          return {
            id: crypto.randomUUID(),
            order_id: orderId,
            service_id: srv ? srv.id : "custom",
            service_name: customName || srv?.name || "Операція",
            price: srv ? getUnitPrice(srv) : 0,
            amount: Math.max(1, Math.floor(Number(r.amount || amount))),
            ...(assignedIds.length > 0
              ? {
                  assigned_user_ids: assignedIds,
                  assigned_user_names: assignedNames,
                }
              : {}),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (items.length === 0) {
        return NextResponse.json(
          { error: "Додайте хоча б одну операцію" },
          { status: 400 }
        );
      }

      state.orders.unshift({
        id: orderId,
        name,
        customer: customer || "—",
        product,
        amount,
        manager: String(body.manager || "").trim() || undefined,
        designer: String(body.designer || "").trim() || undefined,
        date_start,
        date_finish,
        status: "pending",
        position,
        materials: Array.isArray(body.materials) ? body.materials : undefined,
        print_rows: Array.isArray(body.print_rows) ? body.print_rows : undefined,
        prepress_ops: Array.isArray(body.prepress_ops) ? body.prepress_ops : undefined,
        postpress_ops: Array.isArray(body.postpress_ops) ? body.postpress_ops : undefined,
        items,
        created_at: new Date().toISOString(),
      });
    } else if (action === "update_order_status") {
      const orderId = String(body.order_id || "");
      const status = String(body.status || "pending") as OrderStatus;
      const order = state.orders.find((o) => o.id === orderId);
      if (order) order.status = status;
    } else if (action === "update_order_comment") {
      const orderId = String(body.order_id || "");
      const comment =
        typeof body.comment === "string" ? body.comment.trim() || null : null;
      const order = state.orders.find((o) => o.id === orderId);
      if (order) order.comment = comment;
    } else if (action === "update_order_amount") {
      const orderId = String(body.order_id || "");
      const amount = Number(body.amount);
      const order = state.orders.find((o) => o.id === orderId);
      if (order && Number.isFinite(amount) && amount > 0) {
        order.amount = Math.round(amount);
      }
    } else if (action === "update_order_item_amount") {
      const orderId = String(body.order_id || "");
      const itemId = String(body.order_item_id || "");
      const amount = Number(body.amount);
      const order = state.orders.find((o) => o.id === orderId);
      const item = order?.items.find((i) => i.id === itemId);
      if (item && Number.isFinite(amount) && amount > 0) {
        item.amount = Math.round(amount);
      }
    } else if (action === "reorder_order_item") {
      const orderId = String(body.order_id || "");
      const index = Number(body.index);
      const direction = body.direction === "up" ? -1 : 1;
      const order = state.orders.find((o) => o.id === orderId);
      if (
        order &&
        Number.isInteger(index) &&
        index >= 0 &&
        index < order.items.length
      ) {
        const target = index + direction;
        if (target >= 0 && target < order.items.length) {
          const copy = [...order.items];
          [copy[index], copy[target]] = [copy[target], copy[index]];
          order.items = copy;
        }
      }
    } else if (action === "update_order_designer") {
      const orderId = String(body.order_id || "");
      const designer = String(body.designer || "").trim();
      const order = state.orders.find((o) => o.id === orderId);
      if (order) order.designer = designer || undefined;
    } else if (action === "update_order_manager") {
      const orderId = String(body.order_id || "");
      const manager = String(body.manager || "").trim();
      const order = state.orders.find((o) => o.id === orderId);
      if (order) order.manager = manager || undefined;
    } else if (action === "add_print_items_from_order") {
      const orderId = String(body.order_id || "");
      const order = state.orders.find((o) => o.id === orderId);
      if (order && order.print_rows && order.print_rows.length > 0) {
        const newPrintItems = order.print_rows.map((p) => {
          const label = [
            `Друк: ${p.equipment || "Друк"}`,
            p.paper_gsm ? `${p.paper_gsm} г/м` : "",
            p.paper_size || "",
            p.colors || "",
          ]
            .filter(Boolean)
            .join(" · ");
          const sheets = Number(String(p.sheets_print || "").replace(/[^\d]/g, ""));
          return {
            id: crypto.randomUUID(),
            order_id: order.id,
            service_id: "custom",
            service_name: label,
            price: 0,
            amount: sheets > 0 ? sheets : order.amount || 100,
          };
        });
        order.items = [...newPrintItems, ...order.items];
      }
    } else if (action === "update_item_assignees") {
      const orderId = String(body.order_id || "");
      const orderItemId = String(body.order_item_id || "");
      const rawIds = Array.isArray(body.assigned_user_ids)
        ? Array.from(new Set(body.assigned_user_ids.map(String).filter(Boolean)))
        : [];
      const order = state.orders.find((o) => o.id === orderId);
      const item = order?.items.find((i) => i.id === orderItemId);
      if (item) {
        const allUsers = await db.listUsers();
        const userMap = new Map(allUsers.map((u) => [u.id, u.full_name]));
        item.assigned_user_ids = rawIds;
        item.assigned_user_names = rawIds
          .map((id) => userMap.get(id))
          .filter((n): n is string => Boolean(n));
      }
    } else if (action === "delete_order") {
      const orderId = String(body.order_id || "");
      state.orders = state.orders.filter((o) => o.id !== orderId);
    } else if (action === "clock_in") {
      const targetUserId = String(body.user_id || user.id);
      const targetUserName = String(body.user_name || user.full_name);
      const { date, time } = kyivNowDateTime();
      const openShift = state.durations.find(
        (d) => d.user_id === targetUserId && d.date === date && !d.time_finish
      );
      if (!openShift) {
        state.durations.unshift({
          id: crypto.randomUUID(),
          user_id: targetUserId,
          user_name: targetUserName,
          date,
          time_start: time,
          time_finish: null,
        });
      }
    } else if (action === "clock_out") {
      const targetUserId = String(body.user_id || user.id);
      const { date, time } = kyivNowDateTime();
      const openShift = state.durations.find(
        (d) => d.user_id === targetUserId && d.date === date && !d.time_finish
      );
      if (openShift) {
        openShift.time_finish = time;
      }
    } else if (action === "save_category") {
      const name = String(body.name || "").trim();
      if (!name) {
        return NextResponse.json({ error: "Вкажіть назву категорії" }, { status: 400 });
      }
      state.categories.push({
        id: "cat_" + crypto.randomUUID().slice(0, 8),
        name,
        position: state.categories.length + 1,
      });
    } else if (action === "save_service") {
      const name = String(body.name || "").trim();
      const category_id = String(body.category_id || "");
      const price = Math.max(0, Number(body.price || 0));
      const amount = Math.max(1, Math.floor(Number(body.amount || 1)));
      if (!name || !category_id) {
        return NextResponse.json(
          { error: "Вкажіть назву операції та категорію" },
          { status: 400 }
        );
      }
      state.services.push({
        id: "srv_" + crypto.randomUUID().slice(0, 8),
        name,
        category_id,
        price,
        amount,
        position: state.services.length + 1,
      });
    } else if (action === "delete_service") {
      const serviceId = String(body.service_id || "");
      state.services = state.services.filter((s) => s.id !== serviceId);
    } else if (action === "toggle_employee_category") {
      const empId = String(body.user_id || "");
      const catId = String(body.category_id || "");
      if (empId && catId) {
        const list = state.employee_categories[empId] ?? [];
        if (list.includes(catId)) {
          state.employee_categories[empId] = list.filter((id) => id !== catId);
        } else {
          state.employee_categories[empId] = [...list, catId];
        }
      }
    } else if (action === "reset_demo") {
      const fresh = createInitialProductionState();
      fresh.employee_categories[user.id] = fresh.categories.map((c) => c.id);
      await saveState(fresh, user.id, user.full_name);
      return NextResponse.json({ state: fresh });
    } else {
      return NextResponse.json({ error: "Невідома дія" }, { status: 400 });
    }

    await saveState(state, user.id, user.full_name);
    return NextResponse.json({ state });
  } catch (err) {
    console.error("Production API error:", err);
    return NextResponse.json({ error: "Помилка збереження" }, { status: 500 });
  }
}
