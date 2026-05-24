import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { Photo } from "../types";
import { ALLOWED_IMAGE_TYPES, MAX_UPLOAD_BYTES, PHOTO_DIR, STORAGE_DIR, THUMB_DIR } from "./config";

export async function ensureStorageDirs() {
  await Promise.all([
    fs.mkdir(STORAGE_DIR, { recursive: true }),
    fs.mkdir(PHOTO_DIR, { recursive: true }),
    fs.mkdir(THUMB_DIR, { recursive: true }),
  ]);
}

export function hashBuffer(buffer: Buffer): string {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

export function validateImageFile(file: File) {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error("仅支持 JPEG、PNG、WebP 或 GIF 图片。");
  }

  if (file.size <= 0) {
    throw new Error("图片文件为空。");
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("单张图片最大支持 25 MB。");
  }
}

export async function fileToBuffer(file: File): Promise<Buffer> {
  return Buffer.from(await file.arrayBuffer());
}

export async function writeStoredFile(relativePath: string, buffer: Buffer) {
  const absolutePath = path.join(process.cwd(), relativePath);
  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  await fs.writeFile(absolutePath, buffer);
}

export async function readStoredFile(relativePath: string): Promise<Buffer> {
  const normalized = path.normalize(relativePath);
  if (normalized.startsWith("..") || path.isAbsolute(normalized)) {
    throw new Error("Invalid storage path.");
  }
  return fs.readFile(path.join(process.cwd(), normalized));
}

export async function deleteStoredFile(relativePath: string) {
  const normalized = path.normalize(relativePath);
  if (normalized.startsWith("..") || path.isAbsolute(normalized)) {
    throw new Error("Invalid storage path.");
  }
  await fs.rm(path.join(process.cwd(), normalized), { force: true });
}

export async function deletePhotoAssets(photo: Pick<Photo, "storagePath" | "thumbPath">) {
  await Promise.all([
    deleteStoredFile(photo.storagePath),
    deleteStoredFile(photo.thumbPath),
  ]);
}
