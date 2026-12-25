import { NextResponse } from "next/server";
import { errorResponse, isResponse, requireCompanyMembership, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const memberships = await prisma.projectMember.findMany({ where: { userId: user.id }, select: { projectId: true } });
    const projectIds = memberships.map((membership) => membership.projectId);
    const companyMember = await requireCompanyMembership(user.id);
    const comments = await prisma.comment.findMany({
      where: {
        pinnedLabel: { not: null },
        OR: [
          ...(companyMember ? [{ scope: "company" }] : []),
          { scope: "personal", userId: user.id },
          { scope: "project", projectId: { in: projectIds } },
          { scope: "task", task: { projectId: { in: projectIds } } },
        ],
      },
      select: {
        id: true,
        scope: true,
        projectId: true,
        taskId: true,
        pinnedLabel: true,
        pinnedAt: true,
        task: { select: { title: true, projectId: true, project: { select: { name: true } } } },
        project: { select: { name: true } },
      },
      orderBy: { pinnedAt: "asc" },
    });
    const pins = comments.map((comment) => {
      const chatKey = comment.scope === "company" ? "company" : comment.scope === "personal" ? "personal" : comment.scope === "project" && comment.projectId ? `project:${comment.projectId}` : comment.taskId ? `task:${comment.taskId}` : "";
      const projectId = comment.scope === "task" ? comment.task?.projectId ?? null : comment.projectId;
      const projectName = comment.scope === "task" ? comment.task?.project.name ?? null : comment.project?.name ?? null;
      return {
        messageId: comment.id,
        chatKey,
        scope: comment.scope,
        projectId,
        taskId: comment.taskId,
        label: comment.pinnedLabel,
        taskTitle: comment.task?.title ?? null,
        projectName,
      };
    }).filter((pin) => pin.chatKey);
    return NextResponse.json({ pins });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить закреплённые сообщения");
  }
}
