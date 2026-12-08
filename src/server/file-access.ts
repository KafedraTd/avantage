import { prisma } from "@/server/prisma";
import { requireMembership } from "@/server/api";

const FILE_URL_RE = /^\/api\/files\/([0-9a-f-]{36})$/i;

export async function canAccessStoredFile(fileId: string, userId: string): Promise<boolean> {
  const file = await prisma.storedFile.findUnique({ where: { id: fileId } });
  if (!file) return false;

  if (file.projectId) {
    if (await requireMembership(file.projectId, userId)) return true;
  } else if (file.scope === "company") {
    if (await prisma.companyMember.findFirst({ where: { userId }, select: { userId: true } })) return true;
  } else if (file.uploadedById === userId) {
    return true;
  }

  const fileUrl = `/api/files/${file.id}`;
  const sharedRefs = await prisma.$queryRaw<{ scope: string; project_id: string | null; task_id: string | null }[]>`
    SELECT scope, project_id, task_id FROM comments
    WHERE attachments::text LIKE ${`%${fileUrl}%`}
    LIMIT 25
  `;
  if (!sharedRefs.length) return false;

  const [memberships, companyMember] = await Promise.all([
    prisma.projectMember.findMany({ where: { userId }, select: { projectId: true } }),
    prisma.companyMember.findFirst({ where: { userId }, select: { userId: true } }),
  ]);
  const accessibleProjects = new Set(memberships.map((m) => m.projectId));
  const taskIds = sharedRefs.filter((r) => r.scope === "task" && r.task_id).map((r) => r.task_id as string);
  const taskProjects = taskIds.length
    ? await prisma.task.findMany({ where: { id: { in: taskIds } }, select: { projectId: true } })
    : [];

  return (
    sharedRefs.some((r) => r.scope === "company" && Boolean(companyMember)) ||
    sharedRefs.some((r) => r.scope === "project" && Boolean(r.project_id && accessibleProjects.has(r.project_id))) ||
    taskProjects.some((t) => accessibleProjects.has(t.projectId))
  );
}

export async function canAttachStoredFiles(attachments: { dataUrl: string }[], userId: string): Promise<boolean> {
  for (const item of attachments) {
    const match = item.dataUrl.match(FILE_URL_RE);
    if (!match) continue;
    if (!(await canAccessStoredFile(match[1], userId))) return false;
  }
  return true;
}
