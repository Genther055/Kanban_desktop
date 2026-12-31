import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Lock } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { ProductionApp } from "@/components/ProductionApp";

export const dynamic = "force-dynamic";

export default async function ProductionPage() {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/");
  }

  // Тимчасово доступно лише акаунту «ІТ розробник» до офіційного релізу
  const hasProductionAccess =
    user.username === "it_dev" ||
    user.role === "admin" ||
    user.department === "technologist" ||
    user.department === "managers" ||
    user.department === "production";
  if (!hasProductionAccess) {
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

  return <ProductionApp currentUserName={user.full_name} />;
}
