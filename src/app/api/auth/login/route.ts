import { NextResponse } from "next/server";
import { z } from "zod";
import { createSession, verifyPassword } from "@/server/auth";
import { badRequest, errorResponse } from "@/server/api";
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
    const parsed = loginSchema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Введите корректный email и пароль");
    const user = await prisma.user.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
    if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
      return badRequest("Неверный email или пароль", 401);
    }
    await createSession(user.id);
    return NextResponse.json({ user: serializeUser(user) });
  } catch (error) {
    return errorResponse(error, "Не удалось выполнить вход");
  }
}
