export type DepartmentId =
  | "design"
  | "managers"
  | "logistics"
  | "technologist"
  | "production"
  | "roll-label"
  | "accounting"
  | "warehouse"
  | "it";

export interface Department {
  id: DepartmentId;
  name: string;
  shortName: string;
  color: string;
  badgeBg: string;
  badgeText: string;
}

export const DEPARTMENTS: Department[] = [
  {
    id: "design",
    name: "Дизайн",
    shortName: "Дизайн",
    color: "#8b5cf6",
    badgeBg: "bg-violet-100",
    badgeText: "text-violet-800",
  },
  {
    id: "managers",
    name: "Менеджери",
    shortName: "Менеджери",
    color: "#2563eb",
    badgeBg: "bg-blue-100",
    badgeText: "text-blue-800",
  },
  {
    id: "logistics",
    name: "Логістика",
    shortName: "Логістика",
    color: "#0891b2",
    badgeBg: "bg-cyan-100",
    badgeText: "text-cyan-800",
  },
  {
    id: "technologist",
    name: "Технолог",
    shortName: "Технолог",
    color: "#d97706",
    badgeBg: "bg-amber-100",
    badgeText: "text-amber-800",
  },
  {
    id: "production",
    name: "Виробництво",
    shortName: "Виробництво",
    color: "#059669",
    badgeBg: "bg-emerald-100",
    badgeText: "text-emerald-800",
  },
  {
    id: "roll-label",
    name: "Рулонна етикетка",
    shortName: "Рулонна етик.",
    color: "#e11d48",
    badgeBg: "bg-rose-100",
    badgeText: "text-rose-800",
  },
  {
    id: "accounting",
    name: "Бухгалтерія",
    shortName: "Бухгалтерія",
    color: "#475569",
    badgeBg: "bg-slate-200",
    badgeText: "text-slate-800",
  },
  {
    id: "warehouse",
    name: "Склад",
    shortName: "Склад",
    color: "#ea580c",
    badgeBg: "bg-orange-100",
    badgeText: "text-orange-800",
  },
  {
    id: "it",
    name: "IT",
    shortName: "IT",
    color: "#4f46e5",
    badgeBg: "bg-indigo-100",
    badgeText: "text-indigo-800",
  },
];

export const DEPARTMENT_MAP: Record<DepartmentId, Department> = DEPARTMENTS.reduce(
  (acc, d) => {
    acc[d.id] = d;
    return acc;
  },
  {} as Record<DepartmentId, Department>
);

export interface TaskComment {
  id: string;
  task_id: string;
  author_id: string;
  author_name: string;
  recipient_id: string | null;
  recipient_name: string | null;
  body: string;
  created_at: string;
}

export type TaskStatus = "todo" | "in_progress" | "done";
export type TaskPriority = "normal" | "urgent";
export type UserRole = "admin" | "employee";

export interface ColumnDef {
  id: TaskStatus;
  title: string;
  dotColor: string;
  headerBg: string;
  headerText: string;
}

export const COLUMNS: ColumnDef[] = [
  {
    id: "todo",
    title: "Виконати",
    dotColor: "bg-slate-500",
    headerBg: "bg-slate-100",
    headerText: "text-slate-800",
  },
  {
    id: "in_progress",
    title: "В роботі",
    dotColor: "bg-blue-500",
    headerBg: "bg-blue-50",
    headerText: "text-blue-800",
  },
  {
    id: "done",
    title: "Готово",
    dotColor: "bg-emerald-500",
    headerBg: "bg-emerald-50",
    headerText: "text-emerald-800",
  },
];

export interface UserRecord {
  id: string;
  username: string;
  password_hash: string;
  pin_code: string | null;
  full_name: string;
  position?: string | null;
  department: DepartmentId;
  secondary_department: string | null;
  role: UserRole;
  telegram_chat_id: string | null;
  card_code?: string | null;
  is_active: boolean;
  last_seen_at?: string | null;
  created_at: string;
}

export interface SafeUser {
  id: string;
  username: string;
  full_name: string;
  position?: string | null;
  department: DepartmentId;
  secondary_department: string | null;
  role: UserRole;
  telegram_chat_id: string | null;
  card_code?: string | null;
  is_active: boolean;
  last_seen_at?: string | null;
  created_at: string;
  pin_code?: string | null;
}

export interface DirectoryUser {
  id: string;
  full_name: string;
  department: DepartmentId;
  secondary_department: string | null;
}

export interface TaskPauseState {
  paused_at: string | null;
  paused_total_ms: number;
  last_paused_at?: string | null;
  last_resumed_at?: string | null;
}

export interface TaskChainStep {
  user_id: string;
  user_name: string;
  department: DepartmentId;
  status: "pending" | "active" | "done";
  note?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
}

export interface TaskChainState {
  steps: TaskChainStep[];
  current_index: number;
  is_order?: boolean;
  order_number?: string | null;
  order_qty?: string | null;
}

export interface TaskRecord {
  id: string;
  title: string;
  description: string;
  department: DepartmentId;
  status: TaskStatus;
  priority: TaskPriority;
  created_by: string;
  assigned_to: string;
  source_task_id: string | null;
  created_at: string;
  due_at?: string | null;
  seen_at?: string | null;
  started_at: string | null;
  completed_at: string | null;
  paused_at?: string | null;
  paused_total_ms?: number;
  last_paused_at?: string | null;
  last_resumed_at?: string | null;
  updated_at: string;
}

export interface TaskWithUsers extends TaskRecord {
  creator_name: string;
  creator_department: DepartmentId;
  assignee_name: string;
  assignee_department: DepartmentId;
  assignee_ids?: string[];
  assignee_names?: string[];
  chain?: TaskChainState | null;
}

export interface NotificationRecord {
  id: string;
  user_id: string;
  task_id: string | null;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
}

export interface PushSubscriptionRecord {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  created_at: string;
}

export type ActivityAction = "created" | "moved" | "edited" | "deleted";

export interface ActivityLogRecord {
  id: string;
  action: ActivityAction;
  task_id: string | null;
  task_title: string;
  department: DepartmentId;
  actor_id: string;
  actor_name: string;
  details: string;
  created_at: string;
}

export type SupportTicketStatus = "open" | "resolved";

export interface SupportTicketRecord {
  id: string;
  user_id: string;
  user_name: string;
  department: DepartmentId;
  message: string;
  status: SupportTicketStatus;
  created_at: string;
  resolved_at: string | null;
}

export interface AdminChatMessage {
  id: string;
  thread_user_id: string;
  sender_id: string;
  sender_name: string;
  sender_role: UserRole;
  department: DepartmentId;
  text: string;
  read_by_admin: boolean;
  read_by_user: boolean;
  created_at: string;
}

export function isValidDepartment(val: string): val is DepartmentId {
  return val in DEPARTMENT_MAP;
}

export function parseExtraDepartments(
  raw?: string | null,
  excludePrimary?: DepartmentId
): DepartmentId[] {
  if (!raw) return [];
  const seen = new Set<DepartmentId>();
  for (const part of raw.split(",")) {
    const clean = part.trim();
    if (isValidDepartment(clean) && clean !== excludePrimary) {
      seen.add(clean);
    }
  }
  return Array.from(seen);
}

export function serializeExtraDepartments(
  input: unknown,
  excludePrimary?: DepartmentId
): string | null {
  if (input === null || input === undefined || input === "") return null;
  const parts: string[] = Array.isArray(input)
    ? input.map((v) => String(v ?? ""))
    : typeof input === "string"
      ? input.split(",")
      : [];
  const seen = new Set<DepartmentId>();
  for (const p of parts) {
    const clean = p.trim();
    if (isValidDepartment(clean) && clean !== excludePrimary) {
      seen.add(clean);
    }
  }
  return seen.size > 0 ? Array.from(seen).join(",") : null;
}

export function getUserDepartments(user: {
  department: DepartmentId;
  secondary_department?: string | null;
}): DepartmentId[] {
  const seen = new Set<DepartmentId>([user.department]);
  for (const d of parseExtraDepartments(
    user.secondary_department,
    user.department
  )) {
    seen.add(d);
  }
  return Array.from(seen);
}

export function userHasDepartment(
  user: {
    department: DepartmentId;
    secondary_department?: string | null;
  },
  dept: DepartmentId
): boolean {
  if (user.department === dept) return true;
  return parseExtraDepartments(user.secondary_department).includes(dept);
}

export function isValidStatus(val: string): val is TaskStatus {
  return val === "todo" || val === "in_progress" || val === "done";
}
