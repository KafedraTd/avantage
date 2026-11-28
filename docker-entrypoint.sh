#!/bin/sh
set -eu

if [ -z "${DATABASE_URL:-}" ]; then
  DATABASE_URL="$(node -e 'const user = encodeURIComponent(process.env.POSTGRES_USER ?? "avantage"); const password = encodeURIComponent(process.env.POSTGRES_PASSWORD ?? "avantage"); const database = encodeURIComponent(process.env.POSTGRES_DB ?? "avantage"); console.log(`postgresql://${user}:${password}@db:5432/${database}?schema=public`)')"
  export DATABASE_URL
fi

exec "$@"
