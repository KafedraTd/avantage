type LoginRateLimitEntry = {
  count: number;
  resetAt: number;
};

const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

const globalForRateLimit = globalThis as unknown as { loginAttempts?: Map<string, LoginRateLimitEntry> };
const attempts = globalForRateLimit.loginAttempts ?? new Map<string, LoginRateLimitEntry>();
globalForRateLimit.loginAttempts = attempts;

function clientKey(request: Request, email: string) {
  const forwardedFor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwardedFor || request.headers.get("x-real-ip") || "local";
  return `${ip}:${email}`;
}

function pruneExpired(now: number) {
  if (attempts.size < 1000) return;
  for (const [key, entry] of attempts) {
    if (entry.resetAt <= now) attempts.delete(key);
  }
}

export function consumeLoginAttempt(request: Request, email: string) {
  const now = Date.now();
  pruneExpired(now);
  const key = clientKey(request, email);
  let entry = attempts.get(key);
  if (!entry || entry.resetAt <= now) entry = { count: 0, resetAt: now + WINDOW_MS };
  if (entry.count >= MAX_ATTEMPTS) {
    attempts.set(key, entry);
    return { allowed: false, retryAfterSeconds: Math.ceil((entry.resetAt - now) / 1000) };
  }
  entry.count += 1;
  attempts.set(key, entry);
  return { allowed: true, retryAfterSeconds: 0, key };
}

export function clearLoginAttempts(request: Request, email: string) {
  attempts.delete(clientKey(request, email));
}
