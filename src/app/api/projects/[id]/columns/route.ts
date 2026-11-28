import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { serializeColumn } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const schema = z.object({ title: z.string().trim().min(1).max(120) });

export async function POST(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!membership) return badRequest("Нет доступа к проекту", 403);
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Введите название колонки");

    const last = await prisma.boardColumn.findFirst({ where: { projectId: id }, orderBy: { position: "desc" }, select: { position: true } });
    const position = (last?.position ?? -1) + 1;
    const column = await prisma.boardColumn.create({
      data: { projectId: id, title: parsed.data.title, position, color: "#e2e8f0" },
    });
    publishProjectEvent(id);
    return NextResponse.json({ column: serializeColumn(column) }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось создать колонку");
  }
}
