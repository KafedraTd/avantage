# Avantage CRM

MVP CRM/системы управления проектами уровня YouGile на стеке:

- Next.js 16 + React 19 + TypeScript
- Tailwind CSS 4 + компоненты в стиле shadcn/ui
- Supabase: Auth, PostgreSQL, Row Level Security
- Docker для self-hosted деплоя на VPS

## Что уже есть в MVP

- лендинг, регистрация и вход по email/паролю;
- список проектов с базовой статистикой;
- создание проекта с автоматическими колонками Kanban;
- Kanban-доска с drag-and-drop перемещением задач между колонками;
- создание и редактирование задач: описание, приоритет, срок, исполнитель, колонка;
- комментарии к задачам;
- добавление участников проекта по email зарегистрированного пользователя;
- SQL-схема с RLS-политиками Supabase.

## Быстрый старт локально

1. Создайте проект в [Supabase](https://supabase.com/).
2. В SQL Editor выполните `supabase/migrations/0001_init.sql`.
3. В Authentication → Sign In / Providers включите Email provider.
4. Скопируйте переменные окружения:

```bash
cp .env.example .env.local
```

5. Заполните `NEXT_PUBLIC_SUPABASE_URL` и `NEXT_PUBLIC_SUPABASE_ANON_KEY` из Project Settings → API.
6. Установите зависимости и запустите:

```bash
npm install
npm run dev
```

Откройте http://localhost:3000.

## Проверка качества

```bash
npm run lint
npm run build
```

## Деплой на VPS «Бегет»

См. `docs/deploy-beget.md`.

## План развития

См. `docs/roadmap.md`.
