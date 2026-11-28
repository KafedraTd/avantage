# Avantage CRM

MVP CRM/системы управления проектами уровня YouGile на стеке:

- Next.js 16 + React 19 + TypeScript
- Tailwind CSS 4 + компоненты в стиле shadcn/ui
- PostgreSQL + Prisma ORM
- собственная авторизация по email/паролю через HTTP-only cookie-сессии
- Server-Sent Events для realtime-синхронизации Kanban и комментариев
- Docker Compose: приложение + PostgreSQL + миграции

## Что уже есть в MVP

- лендинг, регистрация и вход по email/паролю;
- список проектов с базовой статистикой;
- создание проекта с автоматическими колонками Kanban;
- Kanban-доска с drag-and-drop перемещением задач между колонками;
- создание и редактирование задач: описание, приоритет, срок, исполнитель, колонка;
- комментарии к задачам;
- realtime-обновление доски через SSE без Redis/Kafka/отдельного realtime-сервиса;
- добавление участников проекта по email зарегистрированного пользователя;
- Prisma-схема и миграция PostgreSQL.

## Самый простой запуск на своём компьютере

Нужны только Git и Docker Desktop/Docker Engine.

```bash
git clone https://github.com/KafedraTd/avantage.git
cd avantage
cp .env.example .env
docker compose up -d --build
```

Откройте http://localhost:3000 и зарегистрируйте первого пользователя.

Подробная инструкция для новичка, включая Windows PowerShell и объяснение отличия локального запуска от превью Devin: `docs/run-locally.md`.

Полезные команды:

```bash
docker compose logs -f crm   # логи приложения
docker compose logs -f db    # логи PostgreSQL
docker compose down          # остановить
docker compose up -d --build # пересобрать и запустить после обновления кода
```

Данные PostgreSQL сохраняются в Docker volume `postgres_data`, поэтому они не пропадут после перезапуска контейнеров.

## Запуск для разработки

Нужны Node.js 22+ и Docker.

```bash
git clone https://github.com/KafedraTd/avantage.git
cd avantage
cp .env.example .env
npm install
docker compose up -d db
npm run db:migrate:dev
npm run dev
```

Откройте http://localhost:3000.

Дополнительно:

```bash
npm run lint          # ESLint
npm run build         # production build
npm run db:studio     # визуальный просмотр PostgreSQL через Prisma Studio
```

## Деплой на VPS «Бегет»

См. `docs/deploy-beget.md`.

## План развития

См. `docs/roadmap.md`.
