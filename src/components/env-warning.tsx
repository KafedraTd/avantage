export function EnvWarning() {
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <p className="font-semibold">Supabase ещё не подключён</p>
      <p className="mt-1">
        Скопируйте <code>.env.example</code> в <code>.env.local</code> и заполните NEXT_PUBLIC_SUPABASE_URL и
        NEXT_PUBLIC_SUPABASE_ANON_KEY. SQL-схема находится в <code>supabase/migrations/0001_init.sql</code>.
      </p>
    </div>
  );
}
