import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

export function uploadRoot(): string {
  return process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads");
}

function safeExtension(filename: string): string {
  const ext = path.extname(filename).toLowerCase().replace(/[^a-z0-9.]/g, "");
  return ext.length > 0 && ext.length <= 12 ? ext : ".bin";
}

export async function saveUploadedBytes(originalName: string, bytes: Buffer): Promise<string> {
  const root = uploadRoot();
  await mkdir(root, { recursive: true });
  const storageName = `${crypto.randomUUID()}${safeExtension(originalName)}`;
  const target = path.join(/*turbopackIgnore: true*/ root, storageName);
  await writeFile(target, bytes);
  return storageName;
}

export async function readUploadedBytes(storageName: string): Promise<Buffer | null> {
  if (!/^[0-9a-f-]{36}\.[a-z0-9]{1,11}$/i.test(storageName)) return null;
  const target = path.join(/*turbopackIgnore: true*/ uploadRoot(), storageName);
  try {
    return await readFile(/*turbopackIgnore: true*/ target);
  } catch {
    return null;
  }
}

export async function deleteUploadedBytes(storageName: string): Promise<void> {
  if (!/^[0-9a-f-]{36}\.[a-z0-9]{1,11}$/i.test(storageName)) return;
  try {
    await unlink(path.join(/*turbopackIgnore: true*/ uploadRoot(), storageName));
  } catch {
    // файл мог быть уже удалён — не критично
  }
}

export function isInlineSafeMime(mimeType: string): boolean {
  const mime = mimeType.toLowerCase().split(";")[0].trim();
  if (mime === "application/pdf" || mime === "text/plain") return true;
  if (mime.startsWith("image/") && mime !== "image/svg+xml") return true;
  return false;
}
