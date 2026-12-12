import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { DepartmentId, TaskPriority, TaskStatus } from "@/lib/types";

interface DemoTaskSpec {
  title: string;
  description: string;
  department: DepartmentId;
  status: TaskStatus;
  priority: TaskPriority;
  creatorUsername: string;
  assigneeUsername: string;
  createdMinAgo: number;
  startedMinAgo?: number;
  completedMinAgo?: number;
}

const DEMO_TASKS: DemoTaskSpec[] = [
  // === ДИЗАЙН ===
  {
    title: "Макет рулонної етикетки 90×50 мм (Замовлення #412)",
    description: "Перевірити вильоти по 2 мм, CMYK та білу підкладку під прозору плівку.",
    department: "design",
    status: "in_progress",
    priority: "urgent",
    creatorUsername: "pylypenko",
    assigneeUsername: "babii",
    createdMinAgo: 135,
    startedMinAgo: 72,
  },
  {
    title: "Оновити дизайн коробки для серії «Преміум»",
    description: "Додати місце під срібне тиснення та штрих-код EAN-13.",
    department: "design",
    status: "todo",
    priority: "normal",
    creatorUsername: "olefirenko",
    assigneeUsername: "kolesnichenko_d",
    createdMinAgo: 64,
  },
  {
    title: "Правки по тексту на етикетці «Мед Карпат»",
    description: "Змінити вагу нетто з 250 г на 300 г і оновити дату ДСТУ.",
    department: "design",
    status: "todo",
    priority: "normal",
    creatorUsername: "plekanchuk",
    assigneeUsername: "plekanchuk",
    createdMinAgo: 40,
  },
  {
    title: "Підготувати файл під висічку (Замовлення #409)",
    description: "Контур ножа переведено в криві, винесено на окремий шар.",
    department: "design",
    status: "done",
    priority: "normal",
    creatorUsername: "spytsia",
    assigneeUsername: "spytsia",
    createdMinAgo: 260,
    startedMinAgo: 215,
    completedMinAgo: 95,
  },

  // === МЕНЕДЖЕРИ ===
  {
    title: "Узгодити макет та рахунок із клієнтом «АгроСвіт»",
    description: "Чекають фінальний PDF до 15:00 для запуску в друк.",
    department: "managers",
    status: "in_progress",
    priority: "urgent",
    creatorUsername: "netrebych",
    assigneeUsername: "netrebych",
    createdMinAgo: 120,
    startedMinAgo: 55,
  },
  {
    title: "Порахувати КП на 100 000 шт самоклеючих етикеток",
    description: "Клієнт просить 2 варіанти: папір напівглянець і поліпропілен.",
    department: "managers",
    status: "todo",
    priority: "normal",
    creatorUsername: "ratushniak",
    assigneeUsername: "olefirenko",
    createdMinAgo: 48,
  },
  {
    title: "Підписати договір поставки з новим замовником",
    description: "Перевірити реквізити та умови відтермінування 14 днів.",
    department: "managers",
    status: "done",
    priority: "normal",
    creatorUsername: "donchyk",
    assigneeUsername: "donchyk",
    createdMinAgo: 290,
    startedMinAgo: 240,
    completedMinAgo: 110,
  },

  // === ТЕХНОЛОГ ===
  {
    title: "Прорахувати тираж 50 000 рулонних етикеток (#412)",
    description: "Поліпропілен білий глянець, втулка 76 мм, намотка зовнішня.",
    department: "technologist",
    status: "todo",
    priority: "urgent",
    creatorUsername: "babii",
    assigneeUsername: "ivaniuk",
    createdMinAgo: 52,
  },
  {
    title: "Скласти техкарту на друк каталогів А4 (500 шт)",
    description: "Обкладинка 300 г/м² матова ламінація, блок 130 г/м².",
    department: "technologist",
    status: "in_progress",
    priority: "normal",
    creatorUsername: "kosteniuk",
    assigneeUsername: "kosteniuk",
    createdMinAgo: 150,
    startedMinAgo: 80,
  },
  {
    title: "Перевірити витрату фарби по партії #401",
    description: "Звірити фактичний залишок на складі.",
    department: "technologist",
    status: "done",
    priority: "normal",
    creatorUsername: "tymchyshyn",
    assigneeUsername: "tymchyshyn",
    createdMinAgo: 310,
    startedMinAgo: 260,
    completedMinAgo: 140,
  },

  // === ВИРОБНИЦТВО ===
  {
    title: "Друк партії коробок #410 (3 000 аркушів)",
    description: "Звірити колірну пробу з підписаним еталоном.",
    department: "production",
    status: "in_progress",
    priority: "urgent",
    creatorUsername: "ivaniuk",
    assigneeUsername: "burdyha",
    createdMinAgo: 145,
    startedMinAgo: 90,
  },
  {
    title: "Порізка паперу 150 г/м² під формат SRA3",
    description: "Замовлення #411, скласти на палету №3.",
    department: "production",
    status: "todo",
    priority: "normal",
    creatorUsername: "markovych",
    assigneeUsername: "markovych",
    createdMinAgo: 70,
  },
  {
    title: "Палітурні роботи та склейка блоків #404",
    description: "Тираж 400 шт, перевірити рівність корінця.",
    department: "production",
    status: "todo",
    priority: "normal",
    creatorUsername: "boichuk",
    assigneeUsername: "bondar",
    createdMinAgo: 35,
  },
  {
    title: "Упаковка готового тиражу #398 у коробки",
    description: "12 коробок по 500 шт, підписати накладні.",
    department: "production",
    status: "done",
    priority: "normal",
    creatorUsername: "havryliuk",
    assigneeUsername: "havryliuk",
    createdMinAgo: 250,
    startedMinAgo: 195,
    completedMinAgo: 45,
  },

  // === РУЛОННА ЕТИКЕТКА ===
  {
    title: "Перемотка та порізка рулонів по 1 000 шт (#405)",
    description: "Втулка 40 мм, зовнішня намотка, перевірити відстань між етикетками.",
    department: "roll-label",
    status: "in_progress",
    priority: "normal",
    creatorUsername: "pylypenko",
    assigneeUsername: "shyndyruk",
    createdMinAgo: 115,
    startedMinAgo: 50,
  },
  {
    title: "Тестовий прогон термотрансферної етикетки 58×40",
    description: "Перевірити якість клею на холоді.",
    department: "roll-label",
    status: "todo",
    priority: "urgent",
    creatorUsername: "perehonchuk",
    assigneeUsername: "perehonchuk",
    createdMinAgo: 28,
  },

  // === ЛОГІСТИКА ===
  {
    title: "Відправка Новою Поштою — клієнт «АгроСвіт»",
    description: "12 коробок зі складу, забрати до 16:00, ТТН скинути менеджеру.",
    department: "logistics",
    status: "todo",
    priority: "urgent",
    creatorUsername: "ratushniak",
    assigneeUsername: "horobets",
    createdMinAgo: 42,
  },
  {
    title: "Доставка паперу від постачальника на виробництво",
    description: "2 палети крейдованого паперу 170 г/м².",
    department: "logistics",
    status: "done",
    priority: "normal",
    creatorUsername: "ostrovskyi",
    assigneeUsername: "ostrovskyi",
    createdMinAgo: 280,
    startedMinAgo: 220,
    completedMinAgo: 85,
  },

  // === БУХГАЛТЕРІЯ ===
  {
    title: "Виставити рахунок та видаткову по замовленню #412",
    description: "ТОВ «АгроСвіт», з ПДВ, відправити в Медок.",
    department: "accounting",
    status: "todo",
    priority: "normal",
    creatorUsername: "netrebych",
    assigneeUsername: "balzan",
    createdMinAgo: 55,
  },
  {
    title: "Звірити оплати від клієнтів за вчора",
    description: "Підтвердити передплату по 4 замовленнях у роботу.",
    department: "accounting",
    status: "done",
    priority: "normal",
    creatorUsername: "drobovych",
    assigneeUsername: "drobovych",
    createdMinAgo: 230,
    startedMinAgo: 180,
    completedMinAgo: 100,
  },
];

export async function POST() {
  try {
    const current = await getCurrentUser();
    if (!current || current.role !== "admin") {
      return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });
    }

    const users = await db.listUsers();
    const byUsername = new Map(users.map((u) => [u.username.toLowerCase(), u]));
    const fallbackUser = users[0];

    const now = Date.now();
    const isoAgo = (mins: number) => new Date(now - mins * 60_000).toISOString();

    let createdCount = 0;

    for (const spec of DEMO_TASKS) {
      const creator = byUsername.get(spec.creatorUsername) ?? fallbackUser;
      const assignee = byUsername.get(spec.assigneeUsername) ?? fallbackUser;

      const [task] = await db.createTasks([
        {
          title: spec.title,
          description: spec.description,
          department: spec.department,
          priority: spec.priority,
          created_by: creator.id,
          assigned_to: assignee.id,
        },
      ]);

      // Проставляємо реалістичні статуси та час
      if (spec.status !== "todo") {
        await db.updateTask(task.id, {
          status: spec.status,
          started_at: spec.startedMinAgo ? isoAgo(spec.startedMinAgo) : isoAgo(spec.createdMinAgo),
          completed_at: spec.completedMinAgo ? isoAgo(spec.completedMinAgo) : null,
        });
      }

      await db.createActivityLog({
        action: "created",
        task_id: task.id,
        task_title: task.title,
        department: task.department,
        actor_id: creator.id,
        actor_name: creator.full_name,
        details: `Виконавець: ${assignee.full_name}`,
      });

      createdCount++;
    }

    // Додаємо 1 тестовий запис про видалення, щоб можна було перевірити кнопку «Відновити»
    const designer = byUsername.get("babii") ?? fallbackUser;
    await db.createActivityLog({
      action: "deleted",
      task_id: null,
      task_title: "Тестова видалена задача: перевірити макет візиток #399",
      department: "design",
      actor_id: designer.id,
      actor_name: designer.full_name,
      details: `Була в колонці «Виконати» · Виконавець: ${designer.full_name}`,
    });

    return NextResponse.json({ createdCount }, { status: 201 });
  } catch (err) {
    console.error("POST /api/admin/seed-demo error:", err);
    return NextResponse.json(
      { error: "Не вдалося заповнити тестові дані" },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const current = await getCurrentUser();
    if (!current || current.role !== "admin") {
      return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });
    }

    const tasks = await db.listTasks();
    for (const t of tasks) {
      await db.deleteTask(t.id);
    }

    return NextResponse.json({ deletedCount: tasks.length });
  } catch (err) {
    console.error("DELETE /api/admin/seed-demo error:", err);
    return NextResponse.json(
      { error: "Не вдалося очистити задачі" },
      { status: 500 }
    );
  }
}
