import path from "node:path";

export const STORAGE_DIR = path.join(process.cwd(), "storage");
export const PHOTO_DIR = path.join(STORAGE_DIR, "photos");
export const THUMB_DIR = path.join(STORAGE_DIR, "thumbs");
export const DB_PATH = path.join(STORAGE_DIR, "photos.sqlite");

export const BAILIAN_EMBEDDING_MODEL =
  process.env.DASHSCOPE_EMBEDDING_MODEL ?? "qwen3-vl-embedding";
export const BAILIAN_VISION_MODEL =
  process.env.DASHSCOPE_VISION_MODEL ?? "qwen3.6-plus";
export const EMBEDDING_DIMENSION = 1024;
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const MAX_EMBED_IMAGE_BYTES = 4 * 1024 * 1024;

export const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export function extensionForMime(mimeType: string): string {
  switch (mimeType) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    default:
      return "bin";
  }
}
