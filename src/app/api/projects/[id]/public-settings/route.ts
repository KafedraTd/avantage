import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, canManageProject, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";
import { publishProjectEvent } from "@/server/events";
import { prisma } from "@/server/prisma";
import { serializePublicSettings } from "@/server/serializers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

const schema = z.object({
  enabled: z.boolean().optional(),
  showAllColumns: z.boolean().optional(),
  visibleColumnIds: z.array(z.string().uuid()).max(100).optional(),
  theme: z.enum(["light", "dark"]).optional(),
  language: z.enum(["ru", "en"]).optional(),
  backgroundMode: z.enum(["project", "none", "custom"]).optional(),
  backgroundUrl: z.string().max(5_000_000).nullable().optional(),
});

function publicUrl(request: Request, token: string | null) {
  if (!token) return null;
  const fallback = new URL(request.url);
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? fallback.host).split(",")[0].trim();
  const protocol = (request.headers.get("x-forwarded-proto") ?? fallback.protocol.replace(":", "")).split(",")[0].trim();
  return `${protocol}://${host}/board/${token}`;
}

async function loadManager(id: string) {
  const user = await requireUser();
  if (isResponse(user)) return { response: user };
  const membership = await requireMembership(id, user.id);
  if (!membership) return { response: badRequest("Проект не найден или нет доступа", 404) };
  if (!canManageProject(membership.role)) return { response: badRequest("Только управляющий может менять доступ по ссылке", 403) };
  return { user };
}

export async function GET(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const access = await loadManager(id);
    if (access.response) return access.response;
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project) return badRequest("Проект не найден", 404);
    return NextResponse.json({ publicSettings: serializePublicSettings(project), url: publicUrl(request, project.publicLinkToken) });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить доступ по ссылке");
  }
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const access = await loadManager(id);
    if (access.response) return access.response;
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return badRequest("Некорректные настройки доступа по ссылке");
    const input = parsed.data;
    if (input.backgroundUrl && !input.backgroundUrl.startsWith("data:image/jpeg;base64,")) return badRequest("Фон должен быть загруженным JPEG-изображением");
    let visibleColumnIds: string[] | undefined;
    if (input.visibleColumnIds !== undefined) {
      const requested = [...new Set(input.visibleColumnIds)];
      const existing = await prisma.boardColumn.findMany({ where: { projectId: id, id: { in: requested } }, select: { id: true } });
      visibleColumnIds = existing.map((column) => column.id);
    }
    const showAll = input.showAllColumns;
    if (showAll === false && visibleColumnIds && visibleColumnIds.length === 0) return badRequest("Выберите хотя бы одну колонку");
    const current = await prisma.project.findUnique({ where: { id }, select: { publicLinkToken: true, publicLinkEnabled: true } });
    if (!current) return badRequest("Проект не найден", 404);
    const project = await prisma.project.update({
      where: { id },
      data: {
        ...(input.enabled !== undefined ? { publicLinkEnabled: input.enabled } : {}),
        ...(input.enabled && (!current.publicLinkToken || !current.publicLinkEnabled) ? { publicLinkToken: randomBytes(9).toString("base64url") } : {}),
        ...(input.showAllColumns !== undefined ? { publicShowAllColumns: input.showAllColumns } : {}),
        ...(visibleColumnIds !== undefined ? { publicVisibleColumnIds: visibleColumnIds } : {}),
        ...(input.theme !== undefined ? { publicTheme: input.theme } : {}),
        ...(input.language !== undefined ? { publicLanguage: input.language } : {}),
        ...(input.backgroundMode !== undefined ? { publicBackgroundMode: input.backgroundMode } : {}),
        ...(input.backgroundUrl !== undefined ? { publicBackgroundUrl: input.backgroundUrl } : {}),
      },
    });
    publishProjectEvent(id, "project");
    return NextResponse.json({ publicSettings: serializePublicSettings(project), url: publicUrl(request, project.publicLinkToken) });
  } catch (error) {
    return errorResponse(error, "Не удалось сохранить доступ по ссылке");
  }
}
