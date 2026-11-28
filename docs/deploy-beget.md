# Деплой на VPS «Бегет»

## Вариант архитектуры

Рекомендуемый первый вариант:

- Next.js-приложение работает в Docker на VPS «Бегет»;
- Supabase используется как управляемый сервис;
- домен проксируется через Nginx;
- HTTPS выпускается через Certbot/Let's Encrypt.

Так быстрее запустить MVP. Если требуется хранить всю инфраструктуру только на российском VPS, Supabase можно позже перенести в self-hosted вариант, но это отдельный этап: PostgreSQL, GoTrue, PostgREST, Storage, Realtime и резервное копирование.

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

Заполните:

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_ANON_KEY
```

Важно: `NEXT_PUBLIC_*` переменные встраиваются в браузерный bundle на этапе сборки, поэтому после их изменения нужно пересобрать контейнер.

## 4. Запуск

```bash
docker compose up -d --build
docker compose logs -f crm
```

Проверка:

```bash
curl -I http://127.0.0.1:3000
```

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
    }
}
```

Активация:

```bash
sudo ln -s /etc/nginx/sites-available/avantage /etc/nginx/sites-enabled/avantage
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d crm.example.ru
```

## 6. Supabase

1. В SQL Editor выполните `supabase/migrations/0001_init.sql`.
2. В Authentication → Sign In / Providers включите Email.
3. В Authentication → URL Configuration добавьте:
   - Site URL: `https://crm.example.ru`
   - Redirect URL: `https://crm.example.ru/**`
4. Проверьте регистрацию первого пользователя.

## 7. Обновление приложения

```bash
cd /opt/avantage
git pull
docker compose up -d --build
```

## 8. Минимальные операционные требования

Для MVP обычно достаточно 1–2 vCPU и 2 ГБ RAM. Дополнительно стоит настроить:

- резервное копирование Supabase/PostgreSQL;
- мониторинг uptime;
- ротацию логов Docker;
- отдельный staging-контур для проверки обновлений перед production.
