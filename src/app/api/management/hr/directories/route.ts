import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireManagementAccess, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  kind: z.enum(["position", "department", "role"]),
  action: z.enum(["add", "remove"]),
  value: z.string().trim().min(1).max(100),
});

const FIELD_MAP = {
  position: "positionOptions",
  department: "departmentOptions",
  role: "roleOptions",
} as const;

export async function POST(request: Request) {
  try {
    const crossSite = rejectCrossSiteRequest(request);
    if (crossSite) return crossSite;
    const user = await requireUser();
    if (isResponse(user)) return user;
    if (!(await requireManagementAccess(user.id))) return badRequest("Нет доступа к разделу управления", 403);

    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return badRequest("Некорректные параметры справочника");

    const field = FIELD_MAP[parsed.data.kind];
    const value = parsed.data.value;
    const projects = await prisma.project.findMany({ select: { id: true, positionOptions: true, departmentOptions: true, roleOptions: true } });

    for (const project of projects) {
      const current = project[field];
      if (parsed.data.action === "add" && !current.includes(value)) {
        await prisma.project.update({ where: { id: project.id }, data: { [field]: [...current, value].sort() } });
      } else if (parsed.data.action === "remove" && current.includes(value)) {
        await prisma.project.update({ where: { id: project.id }, data: { [field]: current.filter((v) => v !== value) } });
      }
    }

    return NextResponse.json({ ok: true, projectsUpdated: projects.length });
  } catch (error) {
    return errorResponse(error, "Не удалось обновить справочник");
  }
}
