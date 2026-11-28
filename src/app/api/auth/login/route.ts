import { NextResponse } from "next/server";
import { z } from "zod";
import { createSession, verifyPassword } from "@/server/auth";
import { badRequest, errorResponse, rejectCrossSiteRequest } from "@/server/api";
import { clearLoginAttempts, consumeLoginAttempt } from "@/server/rate-limit";
import { prisma } from "@/server/prisma";
import { serializeUser } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export async function POST(request: Request) {
  try {
    const crossSiteResponse = rejectCrossSiteRequest(request);
    if (crossSiteResponse) return crossSiteResponse;
    const parsed = loginSchema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Введите корректный email и пароль");

    const email = parsed.data.email.toLowerCase();
    const rateLimit = consumeLoginAttempt(request, email);
    if (!rateLimit.allowed) {
      return badRequest(`Слишком много попыток входа. Повторите через ${rateLimit.retryAfterSeconds} сек.`, 429);
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
      return badRequest("Неверный email или пароль", 401);
    }
    clearLoginAttempts(request, email);
    await createSession(user.id);
    return NextResponse.json({ user: serializeUser(user) });
  } catch (error) {
    return errorResponse(error, "Не удалось выполнить вход");
  }
}
