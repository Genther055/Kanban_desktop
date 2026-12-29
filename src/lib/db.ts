import crypto from "crypto";
import fs from "fs";
import path from "path";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import {
  ActivityAction,
  ActivityLogRecord,
  AdminChatMessage,
  DepartmentId,
  NotificationRecord,
  PushSubscriptionRecord,
  SupportTicketRecord,
  SupportTicketStatus,
  TaskChainState,
  TaskComment,
  TaskPauseState,
  TaskPriority,
  TaskRecord,
  TaskStatus,
  TaskWithUsers,
  UserRecord,
  UserRole,
} from "./types";
import { SEED_EMPLOYEES } from "./seed-employees";

function hashSeedPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export interface CreateUserInput {
  username: string;
  password_hash: string;
  pin_code?: string | null;
  full_name: string;
  position?: string | null;
  department: DepartmentId;
  secondary_department?: string | null;
  role: UserRole;
  telegram_chat_id?: string | null;
}

export interface UpdateUserInput {
  full_name?: string;
  position?: string | null;
  department?: DepartmentId;
  secondary_department?: string | null;
  role?: UserRole;
  password_hash?: string;
  pin_code?: string | null;
  telegram_chat_id?: string | null;
  card_code?: string | null;
  is_active?: boolean;
}

export interface CreateTaskInput {
  title: string;
  description?: string;
  department: DepartmentId;
  priority?: TaskPriority;
  created_by: string;
  assigned_to: string;
  source_task_id?: string | null;
  due_at?: string | null;
}

export interface UpdateTaskInput {
  title?: string;
  description?: string;
  department?: DepartmentId;
  status?: TaskStatus;
  priority?: TaskPriority;
  assigned_to?: string;
  due_at?: string | null;
  seen_at?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
}

const ONBOARDING_SENTINEL = "__onboarding_v2_done__";
const TASK_PAUSE_SENTINEL = "__task_pause_state__";
const TASK_ASSIGNEES_SENTINEL = "__task_assignees__";
const TASK_CHAIN_SENTINEL = "__task_chain__";
const ADMIN_CHAT_SENTINEL = "__admin_chat_msg__";

interface StoredChatPayload {
  text: string;
  sender_role: UserRole;
  read_by_admin: boolean;
  read_by_user: boolean;
}

function parseChatRow(row: ActivityLogRecord): AdminChatMessage | null {
  if (!row.task_id) return null;
  try {
    const p = JSON.parse(row.details) as Partial<StoredChatPayload>;
    if (!p || typeof p.text !== "string") return null;
    const role: UserRole = p.sender_role === "admin" ? "admin" : "employee";
    return {
      id: row.id,
      thread_user_id: row.task_id,
      sender_id: row.actor_id,
      sender_name: row.actor_name,
      sender_role: role,
      department: row.department,
      text: p.text,
      read_by_admin:
        typeof p.read_by_admin === "boolean"
          ? p.read_by_admin
          : role === "admin",
      read_by_user:
        typeof p.read_by_user === "boolean"
          ? p.read_by_user
          : role !== "admin",
      created_at: row.created_at,
    };
  } catch {
    return null;
  }
}

function parsePauseState(raw?: string | null): TaskPauseState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    return {
      paused_at: typeof parsed.paused_at === "string" ? parsed.paused_at : null,
      paused_total_ms:
        typeof parsed.paused_total_ms === "number" &&
        Number.isFinite(parsed.paused_total_ms)
          ? Math.max(0, parsed.paused_total_ms)
          : 0,
      last_paused_at:
        typeof parsed.last_paused_at === "string"
          ? parsed.last_paused_at
          : null,
      last_resumed_at:
        typeof parsed.last_resumed_at === "string"
          ? parsed.last_resumed_at
          : null,
    };
  } catch {
    return null;
  }
}

interface LocalStoreData {
  users: UserRecord[];
  tasks: TaskRecord[];
  notifications: NotificationRecord[];
  push_subscriptions: PushSubscriptionRecord[];
  activity_logs?: ActivityLogRecord[];
  support_tickets?: SupportTicketRecord[];
}

function getSupabaseUrl(): string | undefined {
  return process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
}

function isSupabaseConfigured(): boolean {
  return Boolean(getSupabaseUrl() && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

let cachedSupabase: SupabaseClient | null = null;
function getSupabase(): SupabaseClient {
  if (!cachedSupabase) {
    cachedSupabase = createClient(
      getSupabaseUrl()!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );
  }
  return cachedSupabase;
}

const DATA_DIR = path.join(process.cwd(), ".data");
const DATA_FILE = path.join(DATA_DIR, "db.json");

function createSeedData(): LocalStoreData {
  const now = new Date();
  const minutesAgo = (m: number) =>
    new Date(now.getTime() - m * 60_000).toISOString();

  const users: UserRecord[] = SEED_EMPLOYEES.map((emp) => ({
    id: crypto.randomUUID(),
    username: emp.username,
    password_hash: hashSeedPassword(emp.pin_code),
    pin_code: emp.pin_code,
    full_name: emp.full_name,
    position: emp.position,
    department: emp.department,
    secondary_department: emp.secondary_department ?? null,
    role: emp.role,
    telegram_chat_id: null,
    is_active: true,
    created_at: minutesAgo(1440),
  }));

  const findByUsername = (u: string) =>
    users.find((x) => x.username === u) ?? users[0];

  const designer = findByUsername("babii");
  const manager = findByUsername("pylypenko");
  const logistics = findByUsername("horobets");
  const tech = findByUsername("ivaniuk");
  const prod = findByUsername("burdyha");
  const roll = findByUsername("shyndyruk");

  const tasks: TaskRecord[] = [
    {
      id: crypto.randomUUID(),
      title: "Підготувати макет етикетки 90×50 мм (Замовлення #412)",
      description: "Перевірити вильоти по 2 мм та CMYK перед передачею технологу.",
      department: "design",
      status: "in_progress",
      priority: "urgent",
      created_by: manager.id,
      assigned_to: designer.id,
      source_task_id: null,
      created_at: minutesAgo(110),
      started_at: minutesAgo(65),
      completed_at: null,
      updated_at: minutesAgo(65),
    },
    {
      id: crypto.randomUUID(),
      title: "Оновити макет для серії «Преміум»",
      description: "Узгодити з менеджером варіант зі срібним тисненням.",
      department: "design",
      status: "todo",
      priority: "normal",
      created_by: designer.id,
      assigned_to: designer.id,
      source_task_id: null,
      created_at: minutesAgo(95),
      started_at: null,
      completed_at: null,
      updated_at: minutesAgo(95),
    },
    {
      id: crypto.randomUUID(),
      title: "Прорахувати тираж 50 000 рулонних етикеток",
      description: "Матеріал: поліпропілен білий глянець, втулка 76 мм.",
      department: "technologist",
      status: "todo",
      priority: "normal",
      created_by: designer.id,
      assigned_to: tech.id,
      source_task_id: null,
      created_at: minutesAgo(40),
      started_at: null,
      completed_at: null,
      updated_at: minutesAgo(40),
    },
    {
      id: crypto.randomUUID(),
      title: "Організувати відправку Новою Поштою — клієнт «АгроСвіт»",
      description: "12 коробок, накладна готова, забрати зі складу до 16:00.",
      department: "logistics",
      status: "todo",
      priority: "urgent",
      created_by: manager.id,
      assigned_to: logistics.id,
      source_task_id: null,
      created_at: minutesAgo(50),
      started_at: null,
      completed_at: null,
      updated_at: minutesAgo(50),
    },
    {
      id: crypto.randomUUID(),
      title: "Запуск друку партії #398",
      description: "Звірити колірну пробу з еталоном.",
      department: "production",
      status: "done",
      priority: "normal",
      created_by: prod.id,
      assigned_to: prod.id,
      source_task_id: null,
      created_at: minutesAgo(240),
      started_at: minutesAgo(200),
      completed_at: minutesAgo(30),
      updated_at: minutesAgo(30),
    },
    {
      id: crypto.randomUUID(),
      title: "Перемотка та порізка рулонів по 1000 шт",
      description: "Замовлення #405, перевірити напрямок намотки (зовнішня).",
      department: "roll-label",
      status: "in_progress",
      priority: "normal",
      created_by: roll.id,
      assigned_to: roll.id,
      source_task_id: null,
      created_at: minutesAgo(130),
      started_at: minutesAgo(45),
      completed_at: null,
      updated_at: minutesAgo(45),
    },
  ];

  return {
    users,
    tasks,
    notifications: [],
    push_subscriptions: [],
    activity_logs: [],
  };
}

function readLocalStore(): LocalStoreData {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    const seed = createSeedData();
    fs.writeFileSync(DATA_FILE, JSON.stringify(seed, null, 2), "utf8");
    return seed;
  }
  const raw = fs.readFileSync(DATA_FILE, "utf8");
  return JSON.parse(raw) as LocalStoreData;
}

function writeLocalStore(data: LocalStoreData): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), "utf8");
}

function enrichTasks(
  tasks: TaskRecord[],
  users: UserRecord[],
  pauseMap?: Map<string, TaskPauseState>,
  extraAssigneesMap?: Map<string, string[]>,
  chainMap?: Map<string, TaskChainState>
): TaskWithUsers[] {
  const userMap = new Map(users.map((u) => [u.id, u]));
  return tasks.map((t) => {
    const creator = userMap.get(t.created_by);
    const assignee = userMap.get(t.assigned_to);
    const pause = pauseMap?.get(t.id);
    const extras = extraAssigneesMap?.get(t.id) ?? [];
    const chain = chainMap?.get(t.id) ?? null;
    const allIds = Array.from(new Set([t.assigned_to, ...extras])).filter(
      Boolean
    );
    const allNames = allIds.map(
      (id) => userMap.get(id)?.full_name ?? "Невідомо"
    );
    return {
      ...t,
      ...(pause
        ? {
            paused_at: pause.paused_at,
            paused_total_ms: pause.paused_total_ms,
            last_paused_at: pause.last_paused_at ?? null,
            last_resumed_at: pause.last_resumed_at ?? null,
          }
        : {}),
      assignee_ids: allIds,
      assignee_names: allNames,
      chain,
      creator_name: creator?.full_name ?? "Невідомо",
      creator_department: creator?.department ?? t.department,
      assignee_name: assignee?.full_name ?? "Невідомо",
      assignee_department: assignee?.department ?? t.department,
    };
  });
}

let supabaseSeedChecked = false;
async function ensureSupabaseSeeded(): Promise<void> {
  if (supabaseSeedChecked || !isSupabaseConfigured()) return;
  const supabase = getSupabase();
  const { count, error } = await supabase
    .from("users")
    .select("id", { count: "exact", head: true });
  if (error) {
    console.error("Supabase users count error:", error.message);
    return;
  }
  if ((count ?? 0) === 0) {
    const rows = SEED_EMPLOYEES.map((emp) => ({
      username: emp.username,
      password_hash: hashSeedPassword(emp.pin_code),
      pin_code: emp.pin_code,
      full_name: emp.full_name,
      department: emp.department,
      secondary_department: emp.secondary_department ?? null,
      role: emp.role,
      is_active: true,
    }));
    const { error: insertError } = await supabase
      .from("users")
      .upsert(rows, { onConflict: "username", ignoreDuplicates: true });
    if (insertError) {
      console.error("Supabase seed insert error:", insertError.message);
      return;
    }
  } else {
    // Одноразове автододавання/виправлення ПІБ (Грозінська Оксана) без повторного відновлення після видалення
    const seedSentinel = "__seed_hrozinska_v2__";
    const { count: sentinelCount } = await supabase
      .from("activity_logs")
      .select("id", { count: "exact", head: true })
      .eq("task_title", seedSentinel);
    if ((sentinelCount ?? 0) === 0) {
      const hrozinska = SEED_EMPLOYEES.find((e) => e.username === "hozinska");
      if (hrozinska) {
        const { data: existing } = await supabase
          .from("users")
          .select("id, full_name")
          .eq("username", hrozinska.username)
          .maybeSingle();

        let actorId: string | undefined = existing?.id;

        if (existing) {
          if (existing.full_name !== hrozinska.full_name) {
            await supabase
              .from("users")
              .update({ full_name: hrozinska.full_name })
              .eq("id", existing.id);
          }
        } else {
          const { data: insertedUser, error: hozErr } = await supabase
            .from("users")
            .upsert(
              {
                username: hrozinska.username,
                password_hash: hashSeedPassword(hrozinska.pin_code),
                pin_code: hrozinska.pin_code,
                full_name: hrozinska.full_name,
                department: hrozinska.department,
                secondary_department: hrozinska.secondary_department ?? null,
                role: hrozinska.role,
                is_active: true,
              },
              { onConflict: "username", ignoreDuplicates: true }
            )
            .select("id")
            .maybeSingle();
          if (hozErr) {
            console.error("Auto-seed hrozinska error:", hozErr.message);
          }
          actorId = insertedUser?.id;
        }

        if (actorId) {
          await supabase.from("activity_logs").insert({
            action: "created",
            task_id: null,
            task_title: seedSentinel,
            department: hrozinska.department,
            actor_id: actorId,
            actor_name: hrozinska.full_name,
            details: "auto_seed",
          });
        }
      }
    }

    // Одноразове автододавання акаунту «ІТ розробник» (повні права адміна + прев'ю нових блоків)
    const devSentinel = "__seed_it_dev_v1__";
    const { count: devSentinelCount } = await supabase
      .from("activity_logs")
      .select("id", { count: "exact", head: true })
      .eq("task_title", devSentinel);
    if ((devSentinelCount ?? 0) === 0) {
      const itDev = SEED_EMPLOYEES.find((e) => e.username === "it_dev");
      if (itDev) {
        const { data: existingDev } = await supabase
          .from("users")
          .select("id")
          .eq("username", itDev.username)
          .maybeSingle();

        let devId: string | undefined = existingDev?.id;

        if (!existingDev) {
          const { data: insertedDev, error: devErr } = await supabase
            .from("users")
            .upsert(
              {
                username: itDev.username,
                password_hash: hashSeedPassword(itDev.pin_code),
                pin_code: itDev.pin_code,
                full_name: itDev.full_name,
                department: itDev.department,
                secondary_department: itDev.secondary_department ?? null,
                role: itDev.role,
                is_active: true,
              },
              { onConflict: "username", ignoreDuplicates: true }
            )
            .select("id")
            .maybeSingle();
          if (devErr) {
            console.error("Auto-seed it_dev error:", devErr.message);
          }
          devId = insertedDev?.id;
        }

        if (devId) {
          await supabase.from("activity_logs").insert({
            action: "created",
            task_id: null,
            task_title: devSentinel,
            department: itDev.department,
            actor_id: devId,
            actor_name: itDev.full_name,
            details: "auto_seed",
          });
        }
      }
    }
  }
  supabaseSeedChecked = true;
}

export const db = {
  isSupabase(): boolean {
    return isSupabaseConfigured();
  },

  // ==================== USERS ====================

  async listUsers(): Promise<UserRecord[]> {
    if (isSupabaseConfigured()) {
      await ensureSupabaseSeeded();
      const { data, error } = await getSupabase()
        .from("users")
        .select("*")
        .order("full_name", { ascending: true });
      if (error) throw new Error(error.message);
      return (data ?? []) as UserRecord[];
    }
    const store = readLocalStore();
    return [...store.users].sort((a, b) =>
      a.full_name.localeCompare(b.full_name, "uk")
    );
  },

  async getUserById(id: string): Promise<UserRecord | null> {
    if (isSupabaseConfigured()) {
      await ensureSupabaseSeeded();
      const { data, error } = await getSupabase()
        .from("users")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return (data as UserRecord) ?? null;
    }
    const store = readLocalStore();
    return store.users.find((u) => u.id === id) ?? null;
  },

  async getUserByIdentifier(identifier: string): Promise<UserRecord | null> {
    const normalized = identifier.trim().toLowerCase();
    if (!normalized) return null;
    const all = await this.listUsers();
    return (
      all.find(
        (u) =>
          u.id === identifier.trim() ||
          u.username.toLowerCase() === normalized ||
          u.full_name.trim().toLowerCase() === normalized
      ) ?? null
    );
  },

  async createUser(input: CreateUserInput): Promise<UserRecord> {
    const username = input.username.trim().toLowerCase();
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabase()
        .from("users")
        .insert({
          username,
          password_hash: input.password_hash,
          pin_code: input.pin_code ?? null,
          full_name: input.full_name.trim(),
          department: input.department,
          secondary_department: input.secondary_department ?? null,
          role: input.role,
          telegram_chat_id: input.telegram_chat_id?.trim() || null,
          is_active: true,
        })
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      return data as UserRecord;
    }
    const store = readLocalStore();
    if (store.users.some((u) => u.username.toLowerCase() === username)) {
      throw new Error("Користувач з таким логіном вже існує");
    }
    const record: UserRecord = {
      id: crypto.randomUUID(),
      username,
      password_hash: input.password_hash,
      pin_code: input.pin_code ?? null,
      full_name: input.full_name.trim(),
      position: input.position?.trim() || null,
      department: input.department,
      secondary_department: input.secondary_department ?? null,
      role: input.role,
      telegram_chat_id: input.telegram_chat_id?.trim() || null,
      is_active: true,
      created_at: new Date().toISOString(),
    };
    store.users.push(record);
    writeLocalStore(store);
    return record;
  },

  async updateUser(
    id: string,
    input: UpdateUserInput
  ): Promise<UserRecord | null> {
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabase()
        .from("users")
        .update(input)
        .eq("id", id)
        .select("*")
        .maybeSingle();
      if (error) throw new Error(error.message);
      return (data as UserRecord) ?? null;
    }
    const store = readLocalStore();
    const idx = store.users.findIndex((u) => u.id === id);
    if (idx === -1) return null;
    store.users[idx] = { ...store.users[idx], ...input };
    writeLocalStore(store);
    return store.users[idx];
  },

  async deleteUser(id: string): Promise<boolean> {
    if (isSupabaseConfigured()) {
      const { error } = await getSupabase().from("users").delete().eq("id", id);
      if (error) throw new Error(error.message);
      return true;
    }
    const store = readLocalStore();
    const before = store.users.length;
    store.users = store.users.filter((u) => u.id !== id);
    writeLocalStore(store);
    return store.users.length < before;
  },

  async touchUserPresence(userId: string): Promise<void> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      const { error } = await getSupabase()
        .from("users")
        .update({ last_seen_at: now })
        .eq("id", userId);
      if (error) {
        // Ігноруємо, якщо колонку last_seen_at ще не додано в Supabase
      }
      return;
    }
    const store = readLocalStore();
    const idx = store.users.findIndex((u) => u.id === userId);
    if (idx !== -1) {
      store.users[idx].last_seen_at = now;
      writeLocalStore(store);
    }
  },

  // ==================== TASKS ====================

  async getPauseStatesMap(): Promise<Map<string, TaskPauseState>> {
    const map = new Map<string, TaskPauseState>();
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabase()
        .from("activity_logs")
        .select("task_id, details, created_at")
        .eq("task_title", TASK_PAUSE_SENTINEL)
        .order("created_at", { ascending: false })
        .limit(1000);
      if (error || !data) return map;
      for (const row of data as {
        task_id: string | null;
        details: string;
      }[]) {
        if (!row.task_id || map.has(row.task_id)) continue;
        const parsed = parsePauseState(row.details);
        if (parsed) map.set(row.task_id, parsed);
      }
      return map;
    }
    const store = readLocalStore();
    for (const l of store.activity_logs ?? []) {
      if (
        l.task_title === TASK_PAUSE_SENTINEL &&
        l.task_id &&
        !map.has(l.task_id)
      ) {
        const parsed = parsePauseState(l.details);
        if (parsed) map.set(l.task_id, parsed);
      }
    }
    return map;
  },

  async saveTaskPauseState(
    taskId: string,
    department: DepartmentId,
    actor: { id: string; full_name: string },
    state: TaskPauseState
  ): Promise<void> {
    const now = new Date().toISOString();
    const serialized = JSON.stringify(state);
    if (isSupabaseConfigured()) {
      const supabase = getSupabase();
      const { data: existingRows } = await supabase
        .from("activity_logs")
        .select("id")
        .eq("task_title", TASK_PAUSE_SENTINEL)
        .eq("task_id", taskId)
        .order("created_at", { ascending: false })
        .limit(5);
      if (existingRows && existingRows.length > 0) {
        await supabase
          .from("activity_logs")
          .update({
            details: serialized,
            actor_id: actor.id,
            actor_name: actor.full_name,
            created_at: now,
          })
          .eq("id", existingRows[0].id);
        if (existingRows.length > 1) {
          const extraIds = existingRows.slice(1).map((r) => r.id);
          await supabase.from("activity_logs").delete().in("id", extraIds);
        }
        return;
      }
      await supabase.from("activity_logs").insert({
        action: "created",
        task_id: taskId,
        task_title: TASK_PAUSE_SENTINEL,
        department,
        actor_id: actor.id,
        actor_name: actor.full_name,
        details: serialized,
        created_at: now,
      });
      return;
    }
    const store = readLocalStore();
    if (!store.activity_logs) store.activity_logs = [];
    const idx = store.activity_logs.findIndex(
      (l) => l.task_title === TASK_PAUSE_SENTINEL && l.task_id === taskId
    );
    if (idx !== -1) {
      store.activity_logs[idx].details = serialized;
      store.activity_logs[idx].actor_id = actor.id;
      store.activity_logs[idx].actor_name = actor.full_name;
      store.activity_logs[idx].created_at = now;
    } else {
      store.activity_logs.unshift({
        id: crypto.randomUUID(),
        action: "created",
        task_id: taskId,
        task_title: TASK_PAUSE_SENTINEL,
        department,
        actor_id: actor.id,
        actor_name: actor.full_name,
        details: serialized,
        created_at: now,
      });
    }
    writeLocalStore(store);
  },

  async getExtraAssigneesMap(): Promise<Map<string, string[]>> {
    const map = new Map<string, string[]>();
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabase()
        .from("activity_logs")
        .select("task_id, details, created_at")
        .eq("task_title", TASK_ASSIGNEES_SENTINEL)
        .order("created_at", { ascending: false })
        .limit(1000);
      if (error || !data) return map;
      for (const row of data as {
        task_id: string | null;
        details: string;
      }[]) {
        if (!row.task_id || map.has(row.task_id)) continue;
        try {
          const parsed = JSON.parse(row.details);
          if (Array.isArray(parsed)) {
            map.set(
              row.task_id,
              parsed.map((v) => String(v)).filter(Boolean)
            );
          }
        } catch {
          // ignore
        }
      }
      return map;
    }
    const store = readLocalStore();
    for (const l of store.activity_logs ?? []) {
      if (
        l.task_title === TASK_ASSIGNEES_SENTINEL &&
        l.task_id &&
        !map.has(l.task_id)
      ) {
        try {
          const parsed = JSON.parse(l.details);
          if (Array.isArray(parsed)) {
            map.set(
              l.task_id,
              parsed.map((v) => String(v)).filter(Boolean)
            );
          }
        } catch {
          // ignore
        }
      }
    }
    return map;
  },

  async saveTaskExtraAssignees(
    taskId: string,
    department: DepartmentId,
    actor: { id: string; full_name: string },
    extraAssigneeIds: string[]
  ): Promise<void> {
    const now = new Date().toISOString();
    const serialized = JSON.stringify(extraAssigneeIds);
    if (isSupabaseConfigured()) {
      const supabase = getSupabase();
      const { data: existingRows } = await supabase
        .from("activity_logs")
        .select("id")
        .eq("task_title", TASK_ASSIGNEES_SENTINEL)
        .eq("task_id", taskId)
        .limit(5);
      if (existingRows && existingRows.length > 0) {
        await supabase
          .from("activity_logs")
          .update({ details: serialized, created_at: now })
          .eq("id", existingRows[0].id);
        return;
      }
      await supabase.from("activity_logs").insert({
        action: "created",
        task_id: taskId,
        task_title: TASK_ASSIGNEES_SENTINEL,
        department,
        actor_id: actor.id,
        actor_name: actor.full_name,
        details: serialized,
        created_at: now,
      });
      return;
    }
    const store = readLocalStore();
    if (!store.activity_logs) store.activity_logs = [];
    const idx = store.activity_logs.findIndex(
      (l) => l.task_title === TASK_ASSIGNEES_SENTINEL && l.task_id === taskId
    );
    if (idx !== -1) {
      store.activity_logs[idx].details = serialized;
      store.activity_logs[idx].created_at = now;
    } else {
      store.activity_logs.unshift({
        id: crypto.randomUUID(),
        action: "created",
        task_id: taskId,
        task_title: TASK_ASSIGNEES_SENTINEL,
        department,
        actor_id: actor.id,
        actor_name: actor.full_name,
        details: serialized,
        created_at: now,
      });
    }
    writeLocalStore(store);
  },

  async getChainStatesMap(): Promise<Map<string, TaskChainState>> {
    const map = new Map<string, TaskChainState>();
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabase()
        .from("activity_logs")
        .select("task_id, details, created_at")
        .eq("task_title", TASK_CHAIN_SENTINEL)
        .order("created_at", { ascending: false })
        .limit(1000);
      if (error || !data) return map;
      for (const row of data as {
        task_id: string | null;
        details: string;
      }[]) {
        if (!row.task_id || map.has(row.task_id)) continue;
        try {
          const parsed = JSON.parse(row.details) as TaskChainState;
          if (parsed && Array.isArray(parsed.steps) && parsed.steps.length > 0) {
            map.set(row.task_id, parsed);
          }
        } catch {
          // ignore
        }
      }
      return map;
    }
    const store = readLocalStore();
    for (const l of store.activity_logs ?? []) {
      if (
        l.task_title === TASK_CHAIN_SENTINEL &&
        l.task_id &&
        !map.has(l.task_id)
      ) {
        try {
          const parsed = JSON.parse(l.details) as TaskChainState;
          if (parsed && Array.isArray(parsed.steps) && parsed.steps.length > 0) {
            map.set(l.task_id, parsed);
          }
        } catch {
          // ignore
        }
      }
    }
    return map;
  },

  async saveTaskChainState(
    taskId: string,
    department: DepartmentId,
    actor: { id: string; full_name: string },
    state: TaskChainState
  ): Promise<void> {
    const now = new Date().toISOString();
    const serialized = JSON.stringify(state);
    if (isSupabaseConfigured()) {
      const supabase = getSupabase();
      const { data: existingRows } = await supabase
        .from("activity_logs")
        .select("id")
        .eq("task_title", TASK_CHAIN_SENTINEL)
        .eq("task_id", taskId)
        .limit(5);
      if (existingRows && existingRows.length > 0) {
        await supabase
          .from("activity_logs")
          .update({
            details: serialized,
            actor_id: actor.id,
            actor_name: actor.full_name,
            created_at: now,
          })
          .eq("id", existingRows[0].id);
        return;
      }
      await supabase.from("activity_logs").insert({
        action: "created",
        task_id: taskId,
        task_title: TASK_CHAIN_SENTINEL,
        department,
        actor_id: actor.id,
        actor_name: actor.full_name,
        details: serialized,
        created_at: now,
      });
      return;
    }
    const store = readLocalStore();
    if (!store.activity_logs) store.activity_logs = [];
    const idx = store.activity_logs.findIndex(
      (l) => l.task_title === TASK_CHAIN_SENTINEL && l.task_id === taskId
    );
    if (idx !== -1) {
      store.activity_logs[idx].details = serialized;
      store.activity_logs[idx].created_at = now;
    } else {
      store.activity_logs.unshift({
        id: crypto.randomUUID(),
        action: "created",
        task_id: taskId,
        task_title: TASK_CHAIN_SENTINEL,
        department,
        actor_id: actor.id,
        actor_name: actor.full_name,
        details: serialized,
        created_at: now,
      });
    }
    writeLocalStore(store);
  },

  async listTasks(filters?: {
    department?: DepartmentId;
  }): Promise<TaskWithUsers[]> {
    const [users, pauseMap, extraAssigneesMap, chainMap] = await Promise.all([
      this.listUsers(),
      this.getPauseStatesMap().catch(() => new Map<string, TaskPauseState>()),
      this.getExtraAssigneesMap().catch(() => new Map<string, string[]>()),
      this.getChainStatesMap().catch(() => new Map<string, TaskChainState>()),
    ]);
    if (isSupabaseConfigured()) {
      let query = getSupabase()
        .from("tasks")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);
      if (filters?.department) {
        query = query.eq("department", filters.department);
      }
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return enrichTasks(
        (data ?? []) as TaskRecord[],
        users,
        pauseMap,
        extraAssigneesMap,
        chainMap
      );
    }
    const store = readLocalStore();
    let tasks = [...store.tasks];
    if (filters?.department) {
      tasks = tasks.filter((t) => t.department === filters.department);
    }
    tasks.sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    return enrichTasks(tasks, users, pauseMap, extraAssigneesMap, chainMap);
  },

  async getTaskById(id: string): Promise<TaskRecord | null> {
    if (isSupabaseConfigured()) {
      const [{ data, error }, pauseMap] = await Promise.all([
        getSupabase().from("tasks").select("*").eq("id", id).maybeSingle(),
        this.getPauseStatesMap().catch(() => new Map<string, TaskPauseState>()),
      ]);
      if (error) throw new Error(error.message);
      if (!data) return null;
      const pause = pauseMap.get(id);
      return {
        ...(data as TaskRecord),
        ...(pause
          ? {
              paused_at: pause.paused_at,
              paused_total_ms: pause.paused_total_ms,
              last_paused_at: pause.last_paused_at ?? null,
              last_resumed_at: pause.last_resumed_at ?? null,
            }
          : {}),
      };
    }
    const store = readLocalStore();
    const found = store.tasks.find((t) => t.id === id) ?? null;
    if (!found) return null;
    const pauseMap = await this.getPauseStatesMap().catch(
      () => new Map<string, TaskPauseState>()
    );
    const pause = pauseMap.get(id);
    return pause
      ? {
          ...found,
          paused_at: pause.paused_at,
          paused_total_ms: pause.paused_total_ms,
          last_paused_at: pause.last_paused_at ?? null,
          last_resumed_at: pause.last_resumed_at ?? null,
        }
      : found;
  },

  async createTasks(inputs: CreateTaskInput[]): Promise<TaskWithUsers[]> {
    const now = new Date().toISOString();
    const users = await this.listUsers();
    if (isSupabaseConfigured()) {
      const rows = inputs.map((i) => ({
        title: i.title.trim(),
        description: (i.description ?? "").trim(),
        department: i.department,
        status: "todo" as TaskStatus,
        priority: i.priority ?? "normal",
        created_by: i.created_by,
        assigned_to: i.assigned_to,
        source_task_id: i.source_task_id ?? null,
        ...(i.due_at ? { due_at: i.due_at } : {}),
        created_at: now,
        updated_at: now,
      }));
      const { data, error } = await getSupabase()
        .from("tasks")
        .insert(rows)
        .select("*");
      if (error) throw new Error(error.message);
      return enrichTasks((data ?? []) as TaskRecord[], users);
    }
    const store = readLocalStore();
    const created: TaskRecord[] = inputs.map((i) => ({
      id: crypto.randomUUID(),
      title: i.title.trim(),
      description: (i.description ?? "").trim(),
      department: i.department,
      status: "todo",
      priority: i.priority ?? "normal",
      created_by: i.created_by,
      assigned_to: i.assigned_to,
      source_task_id: i.source_task_id ?? null,
      created_at: now,
      due_at: i.due_at ?? null,
      seen_at: i.created_by === i.assigned_to ? now : null,
      started_at: null,
      completed_at: null,
      updated_at: now,
    }));
    store.tasks.unshift(...created);
    writeLocalStore(store);
    return enrichTasks(created, users);
  },

  async updateTask(
    id: string,
    input: UpdateTaskInput
  ): Promise<TaskWithUsers | null> {
    const now = new Date().toISOString();
    const [users, pauseMap] = await Promise.all([
      this.listUsers(),
      this.getPauseStatesMap().catch(() => new Map<string, TaskPauseState>()),
    ]);
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabase()
        .from("tasks")
        .update({ ...input, updated_at: now })
        .eq("id", id)
        .select("*")
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return null;
      return enrichTasks([data as TaskRecord], users, pauseMap)[0];
    }
    const store = readLocalStore();
    const idx = store.tasks.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    store.tasks[idx] = {
      ...store.tasks[idx],
      ...input,
      updated_at: now,
    };
    writeLocalStore(store);
    return enrichTasks([store.tasks[idx]], users, pauseMap)[0];
  },

  async deleteTask(id: string): Promise<boolean> {
    if (isSupabaseConfigured()) {
      const { error } = await getSupabase().from("tasks").delete().eq("id", id);
      if (error) throw new Error(error.message);
      return true;
    }
    const store = readLocalStore();
    const before = store.tasks.length;
    store.tasks = store.tasks.filter((t) => t.id !== id);
    writeLocalStore(store);
    return store.tasks.length < before;
  },

  async markTasksSeen(userId: string, taskId?: string): Promise<void> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      let query = getSupabase()
        .from("tasks")
        .update({ seen_at: now })
        .eq("assigned_to", userId)
        .is("seen_at", null);
      if (taskId) {
        query = query.eq("id", taskId);
      }
      const { error } = await query;
      if (error) {
        console.error("markTasksSeen error:", error.message);
      }
      return;
    }
    const store = readLocalStore();
    let changed = false;
    for (const t of store.tasks) {
      if (
        t.assigned_to === userId &&
        !t.seen_at &&
        (!taskId || t.id === taskId)
      ) {
        t.seen_at = now;
        changed = true;
      }
    }
    if (changed) writeLocalStore(store);
  },

  async hasCompletedOnboarding(userId: string): Promise<boolean> {
    if (isSupabaseConfigured()) {
      const { count, error } = await getSupabase()
        .from("activity_logs")
        .select("id", { count: "exact", head: true })
        .eq("actor_id", userId)
        .eq("task_title", ONBOARDING_SENTINEL);
      if (error) {
        console.error("hasCompletedOnboarding error:", error.message);
        return false;
      }
      return (count ?? 0) > 0;
    }
    const store = readLocalStore();
    return (store.activity_logs ?? []).some(
      (l) => l.actor_id === userId && l.task_title === ONBOARDING_SENTINEL
    );
  },

  async markOnboardingCompleted(user: {
    id: string;
    full_name: string;
    department: DepartmentId;
  }): Promise<void> {
    const already = await this.hasCompletedOnboarding(user.id);
    if (already) return;
    await this.createActivityLog({
      action: "created",
      task_id: null,
      task_title: ONBOARDING_SENTINEL,
      department: user.department,
      actor_id: user.id,
      actor_name: user.full_name,
      details: "completed",
    });
  },

  // ==================== NOTIFICATIONS ====================

  async listNotifications(userId: string): Promise<NotificationRecord[]> {
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabase()
        .from("notifications")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw new Error(error.message);
      return (data ?? []) as NotificationRecord[];
    }
    const store = readLocalStore();
    return store.notifications
      .filter((n) => n.user_id === userId)
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )
      .slice(0, 50);
  },

  async createNotification(input: {
    user_id: string;
    task_id: string | null;
    title: string;
    body: string;
  }): Promise<NotificationRecord> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabase()
        .from("notifications")
        .insert({
          ...input,
          is_read: false,
          created_at: now,
        })
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      return data as NotificationRecord;
    }
    const store = readLocalStore();
    const rec: NotificationRecord = {
      id: crypto.randomUUID(),
      user_id: input.user_id,
      task_id: input.task_id,
      title: input.title,
      body: input.body,
      is_read: false,
      created_at: now,
    };
    store.notifications.unshift(rec);
    writeLocalStore(store);
    return rec;
  },

  async markNotificationsRead(userId: string, id?: string): Promise<void> {
    if (isSupabaseConfigured()) {
      let query = getSupabase()
        .from("notifications")
        .update({ is_read: true })
        .eq("user_id", userId);
      if (id) query = query.eq("id", id);
      const { error } = await query;
      if (error) throw new Error(error.message);
      return;
    }
    const store = readLocalStore();
    store.notifications = store.notifications.map((n) => {
      if (n.user_id === userId && (!id || n.id === id)) {
        return { ...n, is_read: true };
      }
      return n;
    });
    writeLocalStore(store);
  },

  // ==================== PUSH SUBSCRIPTIONS ====================

  async savePushSubscription(input: {
    user_id: string;
    endpoint: string;
    p256dh: string;
    auth: string;
  }): Promise<void> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      const { error } = await getSupabase()
        .from("push_subscriptions")
        .upsert(
          {
            user_id: input.user_id,
            endpoint: input.endpoint,
            p256dh: input.p256dh,
            auth: input.auth,
            created_at: now,
          },
          { onConflict: "endpoint" }
        );
      if (error) throw new Error(error.message);
      return;
    }
    const store = readLocalStore();
    const existingIdx = store.push_subscriptions.findIndex(
      (s) => s.endpoint === input.endpoint
    );
    const rec: PushSubscriptionRecord = {
      id:
        existingIdx >= 0
          ? store.push_subscriptions[existingIdx].id
          : crypto.randomUUID(),
      user_id: input.user_id,
      endpoint: input.endpoint,
      p256dh: input.p256dh,
      auth: input.auth,
      created_at: now,
    };
    if (existingIdx >= 0) {
      store.push_subscriptions[existingIdx] = rec;
    } else {
      store.push_subscriptions.push(rec);
    }
    writeLocalStore(store);
  },

  async getPushSubscriptionsForUser(
    userId: string
  ): Promise<PushSubscriptionRecord[]> {
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabase()
        .from("push_subscriptions")
        .select("*")
        .eq("user_id", userId);
      if (error) throw new Error(error.message);
      return (data ?? []) as PushSubscriptionRecord[];
    }
    const store = readLocalStore();
    return store.push_subscriptions.filter((s) => s.user_id === userId);
  },

  async listAllPushSubscriptions(): Promise<PushSubscriptionRecord[]> {
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabase()
        .from("push_subscriptions")
        .select("*");
      if (error) throw new Error(error.message);
      return (data ?? []) as PushSubscriptionRecord[];
    }
    const store = readLocalStore();
    return [...store.push_subscriptions];
  },

  async hasPowerAlertSent(eventKey: string): Promise<boolean> {
    const sentinel = `__power_alert_${eventKey}__`;
    if (isSupabaseConfigured()) {
      const { count, error } = await getSupabase()
        .from("activity_logs")
        .select("id", { count: "exact", head: true })
        .eq("task_title", sentinel);
      if (error) {
        console.error("hasPowerAlertSent error:", error.message);
        return false;
      }
      return (count ?? 0) > 0;
    }
    const store = readLocalStore();
    return (store.activity_logs ?? []).some((l) => l.task_title === sentinel);
  },

  async markPowerAlertSent(
    eventKey: string,
    actor: { id: string; full_name: string; department: DepartmentId }
  ): Promise<void> {
    const sentinel = `__power_alert_${eventKey}__`;
    await this.createActivityLog({
      action: "created",
      task_id: null,
      task_title: sentinel,
      department: actor.department,
      actor_id: actor.id,
      actor_name: actor.full_name,
      details: "power_alert_sent",
    });
  },

  async getPowerManualOverride(dateKey: string): Promise<string | null> {
    const sentinel = `__power_override_${dateKey}__`;
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabase()
        .from("activity_logs")
        .select("details")
        .eq("task_title", sentinel)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error || !data) return null;
      const val = (data.details || "").trim();
      return val === "__CLEAR__" ? null : val || null;
    }
    const store = readLocalStore();
    const found = (store.activity_logs ?? []).find(
      (l) => l.task_title === sentinel
    );
    if (!found) return null;
    const val = (found.details || "").trim();
    return val === "__CLEAR__" ? null : val || null;
  },

  async setPowerManualOverride(
    dateKey: string,
    rangesText: string,
    actor: { id: string; full_name: string; department: DepartmentId }
  ): Promise<void> {
    const sentinel = `__power_override_${dateKey}__`;
    await this.createActivityLog({
      action: "created",
      task_id: null,
      task_title: sentinel,
      department: actor.department,
      actor_id: actor.id,
      actor_name: actor.full_name,
      details: rangesText.trim() || "__CLEAR__",
    });
  },

  async removePushSubscription(endpoint: string): Promise<void> {
    if (isSupabaseConfigured()) {
      await getSupabase()
        .from("push_subscriptions")
        .delete()
        .eq("endpoint", endpoint);
      return;
    }
    const store = readLocalStore();
    store.push_subscriptions = store.push_subscriptions.filter(
      (s) => s.endpoint !== endpoint
    );
    writeLocalStore(store);
  },

  // ==================== ACTIVITY LOGS ====================

  async createActivityLog(input: {
    action: ActivityAction;
    task_id: string | null;
    task_title: string;
    department: DepartmentId;
    actor_id: string;
    actor_name: string;
    details?: string;
  }): Promise<void> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      const { error } = await getSupabase().from("activity_logs").insert({
        action: input.action,
        task_id: input.task_id,
        task_title: input.task_title,
        department: input.department,
        actor_id: input.actor_id,
        actor_name: input.actor_name,
        details: input.details ?? "",
        created_at: now,
      });
      if (error) {
        console.error("activity_logs insert error:", error.message);
      }
      return;
    }
    const store = readLocalStore();
    if (!store.activity_logs) store.activity_logs = [];
    store.activity_logs.unshift({
      id: crypto.randomUUID(),
      action: input.action,
      task_id: input.task_id,
      task_title: input.task_title,
      department: input.department,
      actor_id: input.actor_id,
      actor_name: input.actor_name,
      details: input.details ?? "",
      created_at: now,
    });
    if (store.activity_logs.length > 500) {
      store.activity_logs = store.activity_logs.slice(0, 500);
    }
    writeLocalStore(store);
  },

  async listActivityLogs(filters?: {
    departments?: DepartmentId[];
    limit?: number;
  }): Promise<{ logs: ActivityLogRecord[]; tableMissing?: boolean }> {
    const limit = filters?.limit ?? 150;
    if (isSupabaseConfigured()) {
      let query = getSupabase()
        .from("activity_logs")
        .select("*")
        .not("task_title", "like", "\\_\\_%")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (filters?.departments && filters.departments.length > 0) {
        query = query.in("department", filters.departments);
      }
      const { data, error } = await query;
      if (error) {
        console.error("activity_logs select error:", error.message);
        return { logs: [], tableMissing: true };
      }
      const cleanLogs = ((data ?? []) as ActivityLogRecord[]).filter(
        (l) => !l.task_title.startsWith("__")
      );
      return { logs: cleanLogs };
    }
    const store = readLocalStore();
    let logs = [...(store.activity_logs ?? [])].filter(
      (l) => !l.task_title.startsWith("__")
    );
    if (filters?.departments && filters.departments.length > 0) {
      const allowed = new Set(filters.departments);
      logs = logs.filter((l) => allowed.has(l.department));
    }
    logs.sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    return { logs: logs.slice(0, limit) };
  },

  async getActivityLogById(id: string): Promise<ActivityLogRecord | null> {
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabase()
        .from("activity_logs")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (error) return null;
      return (data as ActivityLogRecord) ?? null;
    }
    const store = readLocalStore();
    return (store.activity_logs ?? []).find((l) => l.id === id) ?? null;
  },

  // ==================== SUPPORT TICKETS ====================

  async listSupportTickets(filters?: {
    userId?: string;
  }): Promise<{ tickets: SupportTicketRecord[]; tableMissing?: boolean }> {
    if (isSupabaseConfigured()) {
      let query = getSupabase()
        .from("support_tickets")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (filters?.userId) {
        query = query.eq("user_id", filters.userId);
      }
      const { data, error } = await query;
      if (error) {
        console.error("support_tickets select error:", error.message);
        return { tickets: [], tableMissing: true };
      }
      return { tickets: (data ?? []) as SupportTicketRecord[] };
    }
    const store = readLocalStore();
    let tickets = [...(store.support_tickets ?? [])];
    if (filters?.userId) {
      tickets = tickets.filter((t) => t.user_id === filters.userId);
    }
    tickets.sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    return { tickets };
  },

  async createSupportTicket(input: {
    user_id: string;
    user_name: string;
    department: DepartmentId;
    message: string;
  }): Promise<SupportTicketRecord> {
    const now = new Date().toISOString();
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabase()
        .from("support_tickets")
        .insert({
          user_id: input.user_id,
          user_name: input.user_name,
          department: input.department,
          message: input.message.trim(),
          status: "open",
          created_at: now,
        })
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      return data as SupportTicketRecord;
    }
    const store = readLocalStore();
    if (!store.support_tickets) store.support_tickets = [];
    const rec: SupportTicketRecord = {
      id: crypto.randomUUID(),
      user_id: input.user_id,
      user_name: input.user_name,
      department: input.department,
      message: input.message.trim(),
      status: "open",
      created_at: now,
      resolved_at: null,
    };
    store.support_tickets.unshift(rec);
    writeLocalStore(store);
    return rec;
  },

  async updateSupportTicketStatus(
    id: string,
    status: SupportTicketStatus
  ): Promise<SupportTicketRecord | null> {
    const resolvedAt = status === "resolved" ? new Date().toISOString() : null;
    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabase()
        .from("support_tickets")
        .update({ status, resolved_at: resolvedAt })
        .eq("id", id)
        .select("*")
        .maybeSingle();
      if (error) throw new Error(error.message);
      return (data as SupportTicketRecord) ?? null;
    }
    const store = readLocalStore();
    if (!store.support_tickets) return null;
    const idx = store.support_tickets.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    store.support_tickets[idx] = {
      ...store.support_tickets[idx],
      status,
      resolved_at: resolvedAt,
    };
    writeLocalStore(store);
    return store.support_tickets[idx];
  },

  // ==================== ADMIN ↔ COLLEAGUE CHAT ====================

  async listAdminChatMessages(
    threadUserId?: string
  ): Promise<AdminChatMessage[]> {
    if (isSupabaseConfigured()) {
      let query = getSupabase()
        .from("activity_logs")
        .select("*")
        .eq("task_title", ADMIN_CHAT_SENTINEL)
        .order("created_at", { ascending: false })
        .limit(600);
      if (threadUserId) {
        query = query.eq("task_id", threadUserId);
      }
      const { data, error } = await query;
      if (error || !data) return [];
      const msgs = (data as ActivityLogRecord[])
        .map(parseChatRow)
        .filter((x): x is AdminChatMessage => x !== null)
        .reverse();
      return msgs;
    }
    const store = readLocalStore();
    return (store.activity_logs ?? [])
      .filter(
        (l) =>
          l.task_title === ADMIN_CHAT_SENTINEL &&
          (!threadUserId || l.task_id === threadUserId)
      )
      .map(parseChatRow)
      .filter((x): x is AdminChatMessage => x !== null)
      .sort(
        (a, b) =>
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );
  },

  async createAdminChatMessage(input: {
    thread_user_id: string;
    sender_id: string;
    sender_name: string;
    sender_role: UserRole;
    department: DepartmentId;
    text: string;
  }): Promise<AdminChatMessage> {
    const now = new Date().toISOString();
    const payload: StoredChatPayload = {
      text: input.text.trim(),
      sender_role: input.sender_role,
      read_by_admin: input.sender_role === "admin",
      read_by_user: input.sender_role !== "admin",
    };
    const serialized = JSON.stringify(payload);

    if (isSupabaseConfigured()) {
      const { data, error } = await getSupabase()
        .from("activity_logs")
        .insert({
          action: "created",
          task_id: input.thread_user_id,
          task_title: ADMIN_CHAT_SENTINEL,
          department: input.department,
          actor_id: input.sender_id,
          actor_name: input.sender_name,
          details: serialized,
          created_at: now,
        })
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      const parsed = parseChatRow(data as ActivityLogRecord);
      if (!parsed) throw new Error("Не вдалося зберегти повідомлення");
      return parsed;
    }

    const store = readLocalStore();
    if (!store.activity_logs) store.activity_logs = [];
    const rec: ActivityLogRecord = {
      id: crypto.randomUUID(),
      action: "created",
      task_id: input.thread_user_id,
      task_title: ADMIN_CHAT_SENTINEL,
      department: input.department,
      actor_id: input.sender_id,
      actor_name: input.sender_name,
      details: serialized,
      created_at: now,
    };
    store.activity_logs.unshift(rec);
    writeLocalStore(store);
    return parseChatRow(rec)!;
  },

  async markAdminChatThreadRead(
    threadUserId: string,
    readerRole: UserRole
  ): Promise<void> {
    if (isSupabaseConfigured()) {
      const supabase = getSupabase();
      const { data } = await supabase
        .from("activity_logs")
        .select("*")
        .eq("task_title", ADMIN_CHAT_SENTINEL)
        .eq("task_id", threadUserId)
        .order("created_at", { ascending: false })
        .limit(100);
      if (!data) return;

      const toUpdate: { id: string; details: string }[] = [];
      for (const row of data as ActivityLogRecord[]) {
        const msg = parseChatRow(row);
        if (!msg) continue;
        const needsUpdate =
          readerRole === "admin" ? !msg.read_by_admin : !msg.read_by_user;
        if (needsUpdate) {
          const updatedPayload: StoredChatPayload = {
            text: msg.text,
            sender_role: msg.sender_role,
            read_by_admin: readerRole === "admin" ? true : msg.read_by_admin,
            read_by_user: readerRole !== "admin" ? true : msg.read_by_user,
          };
          toUpdate.push({
            id: row.id,
            details: JSON.stringify(updatedPayload),
          });
        }
      }

      await Promise.all(
        toUpdate.map((item) =>
          supabase
            .from("activity_logs")
            .update({ details: item.details })
            .eq("id", item.id)
        )
      );
      return;
    }

    const store = readLocalStore();
    let changed = false;
    for (const row of store.activity_logs ?? []) {
      if (
        row.task_title === ADMIN_CHAT_SENTINEL &&
        row.task_id === threadUserId
      ) {
        const msg = parseChatRow(row);
        if (!msg) continue;
        const needsUpdate =
          readerRole === "admin" ? !msg.read_by_admin : !msg.read_by_user;
        if (needsUpdate) {
          row.details = JSON.stringify({
            text: msg.text,
            sender_role: msg.sender_role,
            read_by_admin: readerRole === "admin" ? true : msg.read_by_admin,
            read_by_user: readerRole !== "admin" ? true : msg.read_by_user,
          });
          changed = true;
        }
      }
    }
    if (changed) writeLocalStore(store);
  },

  async listTaskComments(taskId: string): Promise<TaskComment[]> {
    const users = await this.listUsers();
    const userMap = new Map(users.map((u) => [u.id, u.full_name]));

    if (isSupabaseConfigured()) {
      const sb = getSupabase();
      const { data, error } = await sb
        .from("task_comments")
        .select("id, task_id, author_id, recipient_id, body, created_at")
        .eq("task_id", taskId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []).map((row: {
        id: string;
        task_id: string;
        author_id: string;
        recipient_id: string | null;
        body: string;
        created_at: string;
      }) => ({
        id: row.id,
        task_id: row.task_id,
        author_id: row.author_id,
        author_name: userMap.get(row.author_id) ?? "Користувач",
        recipient_id: row.recipient_id ?? null,
        recipient_name: row.recipient_id ? userMap.get(row.recipient_id) ?? null : null,
        body: row.body,
        created_at: row.created_at,
      }));
    }

    const store = readLocalStore() as ReturnType<typeof readLocalStore> & {
      task_comments?: Array<{
        id: string;
        task_id: string;
        author_id: string;
        recipient_id: string | null;
        body: string;
        created_at: string;
      }>;
    };
    const rows = (store.task_comments ?? []).filter((c) => c.task_id === taskId);
    rows.sort((a, b) => a.created_at.localeCompare(b.created_at));
    return rows.map((row) => ({
      id: row.id,
      task_id: row.task_id,
      author_id: row.author_id,
      author_name: userMap.get(row.author_id) ?? "Користувач",
      recipient_id: row.recipient_id ?? null,
      recipient_name: row.recipient_id ? userMap.get(row.recipient_id) ?? null : null,
      body: row.body,
      created_at: row.created_at,
    }));
  },

  async createTaskComment(input: {
    task_id: string;
    author_id: string;
    recipient_id: string | null;
    body: string;
  }): Promise<TaskComment> {
    const users = await this.listUsers();
    const userMap = new Map(users.map((u) => [u.id, u.full_name]));

    if (isSupabaseConfigured()) {
      const sb = getSupabase();
      const { data, error } = await sb
        .from("task_comments")
        .insert({
          task_id: input.task_id,
          author_id: input.author_id,
          recipient_id: input.recipient_id,
          body: input.body,
        })
        .select("id, task_id, author_id, recipient_id, body, created_at")
        .single();
      if (error) throw error;
      return {
        id: data.id,
        task_id: data.task_id,
        author_id: data.author_id,
        author_name: userMap.get(data.author_id) ?? "Користувач",
        recipient_id: data.recipient_id ?? null,
        recipient_name: rowName(data.recipient_id, userMap),
        body: data.body,
        created_at: data.created_at,
      };
    }

    const store = readLocalStore() as ReturnType<typeof readLocalStore> & {
      task_comments?: Array<{
        id: string;
        task_id: string;
        author_id: string;
        recipient_id: string | null;
        body: string;
        created_at: string;
      }>;
    };
    const row = {
      id: crypto.randomUUID(),
      task_id: input.task_id,
      author_id: input.author_id,
      recipient_id: input.recipient_id,
      body: input.body,
      created_at: new Date().toISOString(),
    };
    if (!store.task_comments) store.task_comments = [];
    store.task_comments.push(row);
    writeLocalStore(store);
    return {
      id: row.id,
      task_id: row.task_id,
      author_id: row.author_id,
      author_name: userMap.get(row.author_id) ?? "Користувач",
      recipient_id: row.recipient_id,
      recipient_name: row.recipient_id ? userMap.get(row.recipient_id) ?? null : null,
      body: row.body,
      created_at: row.created_at,
    };
  },
};

function rowName(id: string | null | undefined, userMap: Map<string, string>): string | null {
  return id ? userMap.get(id) ?? null : null;
}
