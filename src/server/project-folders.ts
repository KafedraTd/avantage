import { prisma } from "@/server/prisma";

export function canUseProjectFolder(folderId: string, userId: string) {
  return prisma.projectFolder.findFirst({
    where: {
      id: folderId,
      OR: [
        { ownerId: userId },
        { projects: { some: { members: { some: { userId } } } } },
      ],
    },
    select: { id: true },
  });
}
