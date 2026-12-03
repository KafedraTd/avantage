# Деплой на VPS «Бегет»

## Архитектура

Production-вариант полностью self-hosted:

- Next.js-приложение в Docker;
- PostgreSQL в Docker на том же VPS;
- Prisma migrations применяются отдельным одноразовым контейнером `migrate`;
- realtime работает через Server-Sent Events внутри Next.js, отдельный Redis/Kafka не нужен;
- Nginx проксирует домен на приложение;
- HTTPS выпускается через Certbot/Let's Encrypt.

Важно: SSE-синхронизация рассчитана на один запущенный экземпляр приложения. Для слабого VPS и команды это подходящий лёгкий вариант. Если позже понадобится несколько экземпляров приложения за балансировщиком, SSE потребует общий pub/sub слой.

## 1. Подготовка VPS

На Ubuntu/Debian:

```bash
sudo apt update
sudo apt install -y docker.io docker-compose-v2 nginx certbot python3-certbot-nginx git
sudo systemctl enable --now docker
```

## 2. Загрузка кода

```bash
cd /opt
sudo git clone https://github.com/KafedraTd/avantage.git
sudo chown -R $USER:$USER /opt/avantage
cd /opt/avantage
```

Если репозиторий приватный, настройте deploy key или access token.

## 3. Переменные окружения

```bash
cp .env.example .env
nano .env
```

Для локального запуска значений по умолчанию достаточно, но на сервере обязательно замените пароль PostgreSQL. Проще всего использовать длинный случайный пароль только из латинских букв и цифр — тогда его не нужно дополнительно URL-кодировать:

```env
POSTGRES_USER=avantage
POSTGRES_PASSWORD=сложный-случайный-пароль
POSTGRES_DB=avantage
DATABASE_URL=postgresql://avantage:сложный-случайный-пароль@localhost:5432/avantage?schema=public
COOKIE_SECURE=true
```

`DATABASE_URL` в `.env` важен в основном для локальных команд Prisma. Если всё же используете в пароле специальные символы, в `DATABASE_URL` их нужно percent-encode. `COOKIE_SECURE=true` включайте на сервере после настройки HTTPS; для локального HTTP запуска оставьте `false`. Внутри Docker приложение и миграции используют внутренний адрес `db:5432` и сами безопасно кодируют логин/пароль.

PostgreSQL опубликован только на `127.0.0.1:5432`, поэтому внешние клиенты из сети не смогут подключиться к базе напрямую. Для ручного доступа с другого компьютера используйте SSH-туннель.

## 4. Запуск

```bash
docker compose up -d --build
docker compose ps
docker compose logs -f crm
```

Проверка:

```bash
curl -I http://127.0.0.1:3000
```

После запуска откройте сайт и зарегистрируйте первого пользователя.

## 5. Nginx и домен

Пример `/etc/nginx/sites-available/avantage`:

```nginx
server {
    listen 80;
    server_name crm.example.ru;

    client_max_body_size 20m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 3600s;
    }
}
```

`proxy_read_timeout` важен для долгоживущих SSE-подключений.

Активация:

```bash
sudo ln -s /etc/nginx/sites-available/avantage /etc/nginx/sites-enabled/avantage
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d crm.example.ru
```

## 6. Обновление приложения

```bash
cd /opt/avantage
git pull
docker compose up -d --build
```

Контейнер `migrate` автоматически применит новые миграции перед запуском приложения.

## 7. Резервное копирование PostgreSQL

Пример ручного backup:

```bash
docker compose exec db pg_dump -U avantage avantage | gzip > avantage-backup-$(date +%F).sql.gz
```

Для production лучше настроить ежедневный cron и хранить копии вне VPS.

## 8. Минимальные требования

Для MVP обычно достаточно 1–2 vCPU и 2 ГБ RAM. Дополнительно стоит настроить:

- мониторинг uptime;
- ротацию логов Docker;
- регулярные backup PostgreSQL;
- отдельный staging-контур для проверки обновлений перед production.
