export type OrderStatus =
  | "pending"
  | "in_process"
  | "done"
  | "completed"
  | "cancelled";

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; bg: string; text: string; border: string }
> = {
  pending: {
    label: "Очікує",
    bg: "bg-zinc-100",
    text: "text-zinc-700",
    border: "border-zinc-200",
  },
  in_process: {
    label: "В роботі",
    bg: "bg-blue-50",
    text: "text-blue-700",
    border: "border-blue-200",
  },
  done: {
    label: "Готово",
    bg: "bg-emerald-50",
    text: "text-emerald-700",
    border: "border-emerald-200",
  },
  completed: {
    label: "Завершено",
    bg: "bg-indigo-50",
    text: "text-indigo-700",
    border: "border-indigo-200",
  },
  cancelled: {
    label: "Скасовано",
    bg: "bg-rose-50",
    text: "text-rose-700",
    border: "border-rose-200",
  },
};

export interface ServiceCategory {
  id: string;
  name: string;
  position: number;
}

export interface ProductionService {
  id: string;
  name: string;
  price: number;
  amount: number; // норматив (за скільки одиниць вказана ціна, зазвичай 1 або 1000)
  category_id: string;
  position: number;
}

export interface OrderItem {
  id: string;
  order_id: string;
  service_id: string;
  service_name: string;
  price: number;
  amount: number; // планова кількість
  assigned_user_ids?: string[];
  assigned_user_names?: string[];
}

export interface MaterialItem {
  name: string;
  amount: string;
  unit?: string;
}

export interface PrintRow {
  equipment: string;
  paper_gsm: string;
  paper_size: string;
  colors: string;
  sheets_single: string;
  sheets_print: string;
  makeready: string;
}

export interface ProcessStepItem {
  name: string;
  amount: string;
}

export interface ProductionOrder {
  id: string;
  name: string; // номер замовлення (наряд)
  customer: string; // замовник (field_2)
  product: string; // назва продукції (field_1)
  amount: number; // загальний тираж
  manager?: string;
  designer?: string;
  date_start: string;
  date_finish: string;
  status: OrderStatus;
  position: number; // пріоритет
  comment?: string | null;
  materials?: MaterialItem[];
  print_rows?: PrintRow[];
  prepress_ops?: ProcessStepItem[];
  postpress_ops?: ProcessStepItem[];
  items: OrderItem[];
  created_at: string;
}

export interface WorkStatRecord {
  id: string;
  user_id: string;
  user_name: string;
  order_id: string;
  order_name: string;
  order_item_id: string;
  service_id: string;
  service_name: string;
  amount: number;
  price: number; // зароблено (unit price * amount)
  date: string; // ISO
}

export interface ShiftDurationRecord {
  id: string;
  user_id: string;
  user_name: string;
  date: string; // YYYY-MM-DD
  time_start: string; // HH:MM
  time_finish: string | null; // HH:MM
}

export interface ProductionLogRecord {
  id: string;
  user_name: string;
  order_name: string;
  service_name: string;
  amount_added: number;
  price_earned: number;
  date: string;
}

export interface ProductionState {
  categories: ServiceCategory[];
  services: ProductionService[];
  // user_id -> category_id[]
  employee_categories: Record<string, string[]>;
  orders: ProductionOrder[];
  statistics: WorkStatRecord[];
  durations: ShiftDurationRecord[];
  logs: ProductionLogRecord[];
}

export function getUnitPrice(service: { price: number; amount: number }): number {
  const norm = service.amount > 0 ? service.amount : 1;
  return service.price / norm;
}

export function createInitialProductionState(): ProductionState {
  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const dayAfter = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);

  const categories: ServiceCategory[] = [
    { id: "cat_print", name: "Друк", position: 1 },
    { id: "cat_cut", name: "Порізка", position: 2 },
    { id: "cat_bind", name: "Палітурка / Післядрук", position: 3 },
    { id: "cat_pack", name: "Пакування", position: 4 },
  ];

  const services: ProductionService[] = [
    { id: "srv_offset", name: "Офсетний друк (аркуш)", price: 0.45, amount: 1, category_id: "cat_print", position: 1 },
    { id: "srv_digital", name: "Цифровий друк (А3)", price: 1.8, amount: 1, category_id: "cat_print", position: 2 },
    { id: "srv_cut", name: "Порізка на гільйотині (шт)", price: 0.12, amount: 1, category_id: "cat_cut", position: 1 },
    { id: "srv_fold", name: "Фальцовка / біговка (шт)", price: 0.25, amount: 1, category_id: "cat_bind", position: 1 },
    { id: "srv_stitch", name: "Зшивання на скобу (шт)", price: 0.6, amount: 1, category_id: "cat_bind", position: 2 },
    { id: "srv_pack", name: "Пакування в пачки (шт)", price: 0.15, amount: 1, category_id: "cat_pack", position: 1 },
    { id: "srv_copy_forms", name: "Копирование форм", price: 4.0, amount: 1, category_id: "cat_print", position: 3 },
    { id: "srv_mount_films", name: "Монтаж пленок (лавсановых)", price: 3.12, amount: 1, category_id: "cat_print", position: 4 },
    { id: "srv_lamination", name: "Ламинирование", price: 0.575, amount: 1, category_id: "cat_bind", position: 3 },
    { id: "srv_emboss", name: "Тиснение сложное", price: 2.53, amount: 1, category_id: "cat_bind", position: 4 },
    { id: "srv_diecut", name: "Высечка", price: 0.039, amount: 1, category_id: "cat_cut", position: 2 },
    { id: "srv_creasing", name: "Биговка", price: 0.1231, amount: 1, category_id: "cat_bind", position: 5 },
    { id: "srv_insert_block", name: "Вставка блока", price: 0.5751, amount: 1, category_id: "cat_bind", position: 6 },
    { id: "srv_cover_make", name: "Изготовление крышки", price: 0.9427, amount: 1, category_id: "cat_bind", position: 7 },
    { id: "srv_block_proc", name: "Обработка блока", price: 0.2617, amount: 1, category_id: "cat_bind", position: 8 },
  ];

  const orders: ProductionOrder[] = [
    {
      id: "ord_demo_1",
      name: "№ 24-101",
      customer: "Вінницябуд (приклад)",
      product: "Буклет А4, 2 фальци, крейд. 150 г/м²",
      amount: 1000,
      date_start: today,
      date_finish: tomorrow,
      status: "in_process",
      position: 1,
      created_at: new Date().toISOString(),
      items: [
        { id: "oi_1", order_id: "ord_demo_1", service_id: "srv_offset", service_name: "Офсетний друк (аркуш)", price: 0.45, amount: 1000 },
        { id: "oi_2", order_id: "ord_demo_1", service_id: "srv_fold", service_name: "Фальцовка / біговка (шт)", price: 0.25, amount: 1000 },
        { id: "oi_3", order_id: "ord_demo_1", service_id: "srv_pack", service_name: "Пакування в пачки (шт)", price: 0.15, amount: 1000 },
      ],
    },
    {
      id: "ord_demo_2",
      name: "№ 24-102",
      customer: "БіоБлиск (приклад)",
      product: "Візитки 90×50, 4+4, мат. лам.",
      amount: 500,
      date_start: today,
      date_finish: dayAfter,
      status: "pending",
      position: 2,
      created_at: new Date().toISOString(),
      items: [
        { id: "oi_4", order_id: "ord_demo_2", service_id: "srv_digital", service_name: "Цифровий друк (А3)", price: 1.8, amount: 25 },
        { id: "oi_5", order_id: "ord_demo_2", service_id: "srv_cut", service_name: "Порізка на гільйотині (шт)", price: 0.12, amount: 500 },
      ],
    },
  ];

  const statistics: WorkStatRecord[] = [
    {
      id: "st_demo_1",
      user_id: "demo",
      user_name: "ІТ розробник",
      order_id: "ord_demo_1",
      order_name: "№ 24-101",
      order_item_id: "oi_1",
      service_id: "srv_offset",
      service_name: "Офсетний друк (аркуш)",
      amount: 400,
      price: 180,
      date: new Date().toISOString(),
    },
  ];

  return {
    categories,
    services,
    employee_categories: {},
    orders,
    statistics,
    durations: [],
    logs: [
      {
        id: "lg_demo_1",
        user_name: "ІТ розробник",
        order_name: "№ 24-101",
        service_name: "Офсетний друк (аркуш)",
        amount_added: 400,
        price_earned: 180,
        date: new Date().toISOString(),
      },
    ],
  };
}
