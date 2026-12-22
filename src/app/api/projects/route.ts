import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireUser } from "@/server/api";
import { logActivity } from "@/server/activity";
import { prisma } from "@/server/prisma";
import { canUseProjectFolder } from "@/server/project-folders";
import { serializeProject } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createProjectSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).optional().nullable(),
  folderId: z.string().uuid().optional().nullable(),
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
        membership_role: membership.role,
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
    if (parsed.data.folderId) {
      const folder = await canUseProjectFolder(parsed.data.folderId, user.id);
      if (!folder) return badRequest("Папка не найдена", 404);
    }

    const colors = ["#bfdbfe", "#7c3aed", "#bbf7d0", "#ea580c", "#dc2626"];
    const existing = await prisma.project.findMany({ select: { positionOptions: true, departmentOptions: true, roleOptions: true }, take: 100 });
    const mergeOpts = (key: "positionOptions" | "departmentOptions" | "roleOptions") => [...new Set(existing.flatMap((pr) => pr[key]))].sort();
    const inherited = existing.length
      ? { positionOptions: mergeOpts("positionOptions"), departmentOptions: mergeOpts("departmentOptions"), roleOptions: mergeOpts("roleOptions") }
      : {};
    const project = await prisma.$transaction(async (tx) => {
      const created = await tx.project.create({
        data: {
          name: parsed.data.name,
          description: parsed.data.description || null,
          ownerId: user.id,
          folderId: parsed.data.folderId ?? null,
          color: colors[Math.floor(Math.random() * colors.length)],
          ...inherited,
        },
      });
      await tx.projectMember.create({ data: { projectId: created.id, userId: user.id, role: "owner" } });
      await tx.boardColumn.createMany({
        data: [
          { projectId: created.id, title: "Сделать", position: 0, color: "#7b869e" },
          { projectId: created.id, title: "В работе", position: 1, color: "#8cacff" },
          { projectId: created.id, title: "На проверке", position: 2, color: "#fce258" },
          { projectId: created.id, title: "Готово", position: 3, color: "#7cae5e" },
        ],
      });
      return created;
    });

    const actorName = (user as { fullName?: string | null }).fullName ?? "";
    await logActivity("company", { id: user.id, name: actorName }, "project_create", "создал новый проект");
    await logActivity(`project:${project.id}`, { id: user.id, name: actorName }, "project_create", `создал проект «${project.name}»`);

    return NextResponse.json({ project: serializeProject(project) }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось создать проект");
  }
}
