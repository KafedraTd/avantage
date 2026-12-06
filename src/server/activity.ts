import { prisma } from "@/server/prisma";

export async function logActivity(chatKey: string, actor: { id: string; name?: string | null } | null, action: string, detail = "") {
  try {
    await prisma.activityEvent.create({ data: { chatKey, actorId: actor?.id ?? null, actorName: actor?.name ?? "", action, detail: detail.slice(0, 500) } });
  } catch {
    // журнал не должен ломать основное действие
  }
}

export async function chatKeyAccess(chatKey: string, userId: string): Promise<boolean> {
  if (chatKey === "personal") return true;
  if (chatKey === "company") {
    const member = await prisma.companyMember.findFirst({ where: { userId } });
    return Boolean(member);
  }
  if (chatKey.startsWith("project:")) {
    const projectId = chatKey.slice("project:".length);
    const member = await prisma.projectMember.findFirst({ where: { projectId, userId } });
    return Boolean(member);
  }
  if (chatKey.startsWith("task:")) {
    const taskId = chatKey.slice("task:".length);
    const task = await prisma.task.findUnique({ where: { id: taskId }, select: { projectId: true } });
    if (!task) return false;
    const member = await prisma.projectMember.findFirst({ where: { projectId: task.projectId, userId } });
    return Boolean(member);
  }
  return false;
}
