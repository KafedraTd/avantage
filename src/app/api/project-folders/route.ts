import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createFolderSchema = z.object({ name: z.string().trim().min(1).max(120) });

function serializeFolder(folder: { id: string; name: string; ownerId: string; createdAt: Date }) {
  return {
    id: folder.id,
    name: folder.name,
    owner_id: folder.ownerId,
    created_at: folder.createdAt.toISOString(),
  };
}

export async function GET() {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const memberships = await prisma.projectMember.findMany({ where: { userId: user.id }, select: { projectId: true } });
    const projectIds = memberships.map((membership) => membership.projectId);
    const folders = await prisma.projectFolder.findMany({
      where: { OR: [{ ownerId: user.id }, { projects: { some: { id: { in: projectIds } } } }] },
      orderBy: { createdAt: "asc" },
    });
    return NextResponse.json({ folders: folders.map(serializeFolder) });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить папки");
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const parsed = createFolderSchema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Введите название папки");
    const folder = await prisma.projectFolder.create({ data: { name: parsed.data.name, ownerId: user.id } });
    return NextResponse.json({ folder: serializeFolder(folder) }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось создать папку");
  }
}
