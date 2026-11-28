import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";
import { serializeProject } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createProjectSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).optional().nullable(),
});

export async function GET() {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;

    const memberships = await prisma.projectMember.findMany({
      where: { userId: user.id },
      include: { project: { include: { _count: { select: { tasks: true, members: true } } } } },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({
      projects: memberships.map((membership) => ({
        ...serializeProject(membership.project),
        tasksCount: membership.project._count.tasks,
        membersCount: membership.project._count.members,
      })),
    });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить проекты");
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const parsed = createProjectSchema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Введите название проекта");

    const colors = ["#bfdbfe", "#7c3aed", "#bbf7d0", "#ea580c", "#dc2626"];
    const project = await prisma.$transaction(async (tx) => {
      const created = await tx.project.create({
        data: {
          name: parsed.data.name,
          description: parsed.data.description || null,
          ownerId: user.id,
          color: colors[Math.floor(Math.random() * colors.length)],
        },
      });
      await tx.projectMember.create({ data: { projectId: created.id, userId: user.id, role: "owner" } });
      await tx.boardColumn.createMany({
        data: [
          { projectId: created.id, title: "Сделать", position: 0, color: "#e2e8f0" },
          { projectId: created.id, title: "В работе", position: 1, color: "#bfdbfe" },
          { projectId: created.id, title: "На проверке", position: 2, color: "#fde68a" },
          { projectId: created.id, title: "Готово", position: 3, color: "#bbf7d0" },
        ],
      });
      return created;
    });

    return NextResponse.json({ project: serializeProject(project) }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось создать проект");
  }
}
