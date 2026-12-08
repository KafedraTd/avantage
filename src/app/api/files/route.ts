import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireMembership, requireUser } from "@/server/api";
import { prisma } from "@/server/prisma";
import { MAX_UPLOAD_BYTES, saveUploadedBytes } from "@/server/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();
const allowedScopes = new Set(["task", "project", "company", "personal", "chat"]);

export async function POST(request: Request) {
  try {
    const crossSite = rejectCrossSiteRequest(request);
    if (crossSite) return crossSite;
    const user = await requireUser();
    if (isResponse(user)) return user;

    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_UPLOAD_BYTES + 1_048_576) {
      return badRequest("Файл должен быть не больше 15 МБ", 413);
    }

    const formData = await request.formData();
    const entry = formData.get("file");
    if (!(entry instanceof File)) return badRequest("Файл не передан");
    if (entry.size === 0) return badRequest("Файл пустой");
    if (entry.size > MAX_UPLOAD_BYTES) return badRequest("Файл должен быть не больше 15 МБ");

    const rawScope = String(formData.get("scope") ?? "personal");
    const scope = allowedScopes.has(rawScope) ? rawScope : "personal";
    const rawProjectId = formData.get("projectId");
    const projectId = typeof rawProjectId === "string" && rawProjectId.trim() ? rawProjectId.trim() : null;

    if (scope === "task" || scope === "project") {
      if (!projectId) return badRequest("Не указан проект для файла");
    }
    if (projectId) {
      if (!uuidSchema.safeParse(projectId).success) return badRequest("Некорректный ID проекта");
      const membership = await requireMembership(projectId, user.id);
      if (!membership) return badRequest("Нет доступа к проекту", 403);
    } else if (scope === "company") {
      const companyMember = await prisma.companyMember.findFirst({ where: { userId: user.id } });
      if (!companyMember) return badRequest("Нет доступа к компании", 403);
    }

    const originalName = (entry.name || "file").slice(0, 180);
    const rawMime = (entry.type || "application/octet-stream").split(";")[0].trim().toLowerCase().slice(0, 120);
    const mimeType = /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(rawMime) ? rawMime : "application/octet-stream";
    const bytes = Buffer.from(await entry.arrayBuffer());
    if (bytes.length === 0 || bytes.length > MAX_UPLOAD_BYTES) return badRequest("Файл должен быть от 1 байта до 15 МБ");
    const storageName = await saveUploadedBytes(originalName, bytes);

    const record = await prisma.storedFile.create({
      data: {
        originalName,
        mimeType,
        size: bytes.length,
        storageName,
        uploadedById: user.id,
        scope,
        projectId,
      },
    });

    return NextResponse.json({
      id: record.id,
      name: record.originalName,
      type: record.mimeType,
      size: record.size,
      url: `/api/files/${record.id}`,
    }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Не удалось загрузить файл");
  }
}
