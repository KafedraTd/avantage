import Link from "next/link";
import { ArrowRight, CheckSquare, Columns3, MessageSquare, ShieldCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const features = [
  { icon: Columns3, title: "Kanban-доски", text: "Колонки, карточки, приоритеты, сроки и исполнители." },
  { icon: Users, title: "Командная работа", text: "Проекты, участники, роли и назначение ответственных." },
  { icon: MessageSquare, title: "Обсуждения", text: "Комментарии внутри задач без потери контекста." },
  { icon: ShieldCheck, title: "PostgreSQL", text: "Локальная база данных, Prisma ORM и собственная авторизация." },
];

export default function Home() {
  return (
    <main className="min-h-screen overflow-hidden bg-[radial-gradient(circle_at_top_left,#dbeafe,transparent_32rem),linear-gradient(180deg,#f8fafc,#eef2ff)]">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <Link href="/" className="flex items-center gap-2 font-bold tracking-tight">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-950 text-white"><CheckSquare className="h-5 w-5" /></span>
          Avantage CRM
        </Link>
        <nav className="flex items-center gap-2">
          <Button asChild variant="ghost"><Link href="/login">Войти</Link></Button>
          <Button asChild><Link href="/signup">Создать аккаунт</Link></Button>
        </nav>
      </header>

      <section className="mx-auto grid max-w-6xl gap-12 px-6 pb-20 pt-14 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
        <div>
          <div className="mb-5 inline-flex rounded-full border border-blue-200 bg-white/70 px-3 py-1 text-sm text-blue-700 shadow-sm">MVP для командной разработки</div>
          <h1 className="max-w-3xl text-5xl font-bold tracking-tight text-slate-950 md:text-6xl">
            Управление проектами и задачами в одном рабочем пространстве
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-8 text-slate-600">
            Avantage — основа CRM уровня YouGile: проекты, Kanban, задачи, исполнители, сроки и комментарии на Next.js, Tailwind CSS, shadcn/ui, PostgreSQL и Prisma.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg"><Link href="/signup">Начать работу <ArrowRight className="h-4 w-4" /></Link></Button>
            <Button asChild size="lg" variant="outline"><Link href="/dashboard">Открыть демо-каркас</Link></Button>
          </div>
        </div>

        <Card className="border-white/70 bg-white/80 shadow-xl shadow-blue-950/5 backdrop-blur">
          <CardContent className="p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <p className="text-sm text-slate-500">Проект</p>
                <h2 className="font-semibold">Запуск продукта</h2>
              </div>
              <div className="flex -space-x-2">
                {['АИ','МК','ДС'].map((item) => <span key={item} className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-blue-100 text-xs font-semibold text-blue-700">{item}</span>)}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {[
                ["Сделать", "Подготовить офер", "Срочно"],
                ["В работе", "Прототип CRM", "Высокий"],
                ["Готово", "Схема данных", "Средний"],
              ].map(([column, task, priority]) => (
                <div key={column} className="rounded-xl bg-slate-100 p-2">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{column}</p>
                  <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
                    <p className="text-sm font-medium">{task}</p>
                    <span className="mt-3 inline-flex rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-700">{priority}</span>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </section>

      <section className="mx-auto grid max-w-6xl gap-4 px-6 pb-20 md:grid-cols-4">
        {features.map(({ icon: Icon, title, text }) => (
          <Card key={title} className="bg-white/80">
            <CardContent className="p-5">
              <Icon className="mb-4 h-6 w-6 text-blue-600" />
              <h3 className="font-semibold">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{text}</p>
            </CardContent>
          </Card>
        ))}
      </section>
    </main>
  );
}
