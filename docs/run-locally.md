# Как запустить CRM на своём компьютере

## Что важно понимать про Devin

Превью справа в Devin — это не ваш компьютер. Оно работает на временной облачной VM Devin и нужно в основном для проверки интерфейса во время разработки.

Чтобы CRM работала именно у вас локально, нужно скачать репозиторий на ваш компьютер и запустить Docker Compose. Тогда приложение и PostgreSQL будут работать на вашем ПК.

## Вариант для Windows, macOS или Linux

### 1. Установите программы

- [Git](https://git-scm.com/downloads)
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) для Windows/macOS или Docker Engine для Linux

После установки Docker Desktop запустите его и дождитесь, пока он полностью загрузится.

### 2. Скачайте проект

Откройте терминал/PowerShell:

```bash
git clone https://github.com/KafedraTd/avantage.git
cd avantage
```

### 3. Создайте файл окружения

Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

macOS/Linux:

```bash
cp .env.example .env
```

Для первого локального запуска ничего внутри `.env` менять не нужно.

### 4. Запустите CRM

```bash
docker compose up -d --build
```

Первый запуск может занять несколько минут: Docker скачает PostgreSQL, установит зависимости и соберёт приложение.

### 5. Откройте CRM

Перейдите в браузере на:

```text
http://localhost:3000
```

Зарегистрируйте первого пользователя. После этого можно создавать проекты, задачи и приглашать других зарегистрированных пользователей по email.

## Как остановить и снова запустить

Остановить:

```bash
docker compose down
```

Запустить снова:

```bash
docker compose up -d
```

Обновить после изменений в коде:

```bash
git pull
docker compose up -d --build
```

## Где хранятся данные

PostgreSQL хранит данные в Docker volume `postgres_data`. Они сохраняются после перезапуска компьютера и контейнеров.

Полностью удалить данные можно так:

```bash
docker compose down -v
```

Используйте это только если хотите начать с чистой базы.

## Если порт 3000 уже занят

Проверьте, не запущено ли другое приложение на `localhost:3000`. Можно остановить его или поменять порт в `docker-compose.yml`:

```yaml
ports:
  - "3001:3000"
```

Тогда CRM будет доступна по адресу `http://localhost:3001`.
