import Link from "next/link";
import { redirect } from "next/navigation";
import { Factory, ArrowLeft, Lock, ClipboardList, Clock, FileSpreadsheet, Settings } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function ProductionPage() {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/");
  }

  // Тимчасово доступно лише акаунту «ІТ розробник» до офіційного релізу
  if (user.username !== "it_dev") {
    return (
      <main className="min-h-screen bg-[#f4f5f7] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-zinc-200 shadow-sm p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-zinc-100 text-zinc-500 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-zinc-900">Розділ у розробці</h1>
          <p className="text-sm text-zinc-600">
            Блок «Виробництво» зараз тестується у закритому режимі та з&apos;явиться після офіційного релізу.
          </p>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            Повернутися до Канбану
          </Link>
        </div>
      </main>
    );
  }

  const modules = [
    {
      title: "Наряди / Замовлення",
      desc: "Номер, замовник, тираж, дедлайн, пріоритет, список операцій і планова кількість.",
      icon: ClipboardList,
    },
    {
      title: "Кабінет виробітку",
      desc: "Фіксація виконаних штук працівником із контролем залишку та автостатусом наряду.",
      icon: Factory,
    },
    {
      title: "Табель часу (зміни)",
      desc: "Кнопки «Прихід» / «Ухід» з автоматичним підрахунком відпрацьованих годин.",
      icon: Clock,
    },
    {
      title: "Статистика та Excel",
      desc: "Підсумки за період, розбивка по днях і вивантаження в Excel (.xlsx).",
      icon: FileSpreadsheet,
    },
    {
      title: "Довідники (Адмін)",
      desc: "Категорії робіт, операції/ціни/нормативи та прив'язка працівників.",
      icon: Settings,
    },
  ];

  return (
    <main className="min-h-screen bg-[#f4f5f7] p-4 sm:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <header className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center">
              <Factory className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-zinc-900 leading-tight">
                Виробництво — облік нарядів
              </h1>
              <p className="text-xs text-zinc-500">
                Закрите прев&apos;ю для: <strong className="text-zinc-700">{user.full_name}</strong> · Живий Канбан не зачеплено
              </p>
            </div>
          </div>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 text-sm font-medium transition"
          >
            <ArrowLeft className="w-4 h-4" />
            До Канбану
          </Link>
        </header>

        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {modules.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="bg-white rounded-2xl border border-zinc-200 p-5 space-y-2 shadow-sm"
              >
                <div className="w-9 h-9 rounded-xl bg-zinc-100 text-zinc-700 flex items-center justify-center">
                  <Icon className="w-4 h-4" />
                </div>
                <h2 className="text-sm font-bold text-zinc-900">{item.title}</h2>
                <p className="text-xs text-zinc-600 leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </section>

        <div className="bg-indigo-50/70 border border-indigo-200 rounded-2xl p-4 text-sm text-indigo-900">
          Каркас готовий і доступний лише акаунту <strong>ІТ розробник</strong>. Після погодження першого етапу додамо сюди робочі таблиці та форми.
        </div>
      </div>
    </main>
  );
}
