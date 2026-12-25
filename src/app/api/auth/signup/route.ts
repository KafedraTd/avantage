import { NextResponse } from "next/server";
import { z } from "zod";
import { createSession, hashPassword } from "@/server/auth";
import { badRequest, errorResponse, rejectCrossSiteRequest } from "@/server/api";
import { prisma } from "@/server/prisma";
import { serializeUser } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const signupSchema = z.object({
  fullName: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(255),
  password: z
    .string()
    .min(6)
    .max(100)
    .refine((password) => new TextEncoder().encode(password).length <= 72, {
      message: "Пароль должен занимать не более 72 байт",
    }),
});

export async function POST(request: Request) {
  try {
    const crossSiteResponse = rejectCrossSiteRequest(request);
    if (crossSiteResponse) return crossSiteResponse;
    const parsed = signupSchema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Проверьте имя, email и пароль (минимум 6 символов)");
    const email = parsed.data.email.toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) return badRequest("Пользователь с таким email уже существует", 409);
    const firstUser = (await prisma.user.count()) === 0;

    const user = await prisma.user.create({
      data: {
        email,
        fullName: parsed.data.fullName,
        passwordHash: await hashPassword(parsed.data.password),
      },
    });
    if (firstUser) await prisma.companyMember.create({ data: { userId: user.id, role: "owner" } });
    await createSession(user.id);
    return NextResponse.json({ user: serializeUser(user) });
  } catch (error) {
    return errorResponse(error, "Не удалось создать аккаунт");
  }
}
