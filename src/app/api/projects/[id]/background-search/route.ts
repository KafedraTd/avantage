import { NextResponse } from "next/server";
import { badRequest, errorResponse, isResponse, requireMembership, requireUser } from "@/server/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
type OpenverseImage = { id?: string; title?: string; url?: string; thumbnail?: string; creator?: string; license?: string; filetype?: string; filesize?: number | null };

export async function GET(request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    const { id } = await params;
    const membership = await requireMembership(id, user.id);
    if (!membership) return badRequest("Проект не найден или нет доступа", 404);
    const query = new URL(request.url).searchParams.get("q")?.trim().slice(0, 100);
    if (!query) return badRequest("Введите запрос для поиска");
    const endpoint = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&page_size=12&mature=false`;
    const response = await fetch(endpoint, { headers: { accept: "application/json" }, cache: "no-store" });
    if (!response.ok) throw new Error(`Openverse: ${response.status}`);
    const data = await response.json() as { results?: OpenverseImage[] };
    return NextResponse.json({
      results: (data.results ?? [])
        .filter((image) => image.thumbnail?.startsWith("https://api.openverse.org/") && (image.filesize == null || image.filesize <= 5_000_000))
        .slice(0, 12)
        .map((image) => ({ id: image.id ?? image.url, title: image.title ?? "Фон", url: image.thumbnail, thumbnail: image.thumbnail, creator: image.creator ?? "", license: image.license ?? "" })),
    });
  } catch (error) {
    return errorResponse(error, "Не удалось найти фоны");
  }
}
