import sharp from "sharp";
import { MAX_EMBED_IMAGE_BYTES } from "./config";

export type ImageInfo = {
  width: number;
  height: number;
};

export async function readImageInfo(buffer: Buffer): Promise<ImageInfo> {
  const metadata = await sharp(buffer, { animated: false }).metadata();

  if (!metadata.width || !metadata.height) {
    throw new Error("无法读取图片尺寸。");
  }

  return {
    width: metadata.width,
    height: metadata.height,
  };
}

export async function createThumbnail(buffer: Buffer): Promise<Buffer> {
  return sharp(buffer, { animated: false })
    .rotate()
    .resize({
      width: 720,
      height: 720,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
}

export async function createEmbeddingDataUrl(buffer: Buffer): Promise<string> {
  let quality = 86;
  let image = await resizeForEmbedding(buffer, quality, 1536);

  while (image.length > MAX_EMBED_IMAGE_BYTES && quality > 48) {
    quality -= 10;
    image = await resizeForEmbedding(buffer, quality, 1280);
  }

  if (image.length > MAX_EMBED_IMAGE_BYTES) {
    image = await resizeForEmbedding(buffer, 58, 960);
  }

  if (image.length > MAX_EMBED_IMAGE_BYTES) {
    throw new Error("图片压缩后仍超过向量 API 限制。");
  }

  return `data:image/jpeg;base64,${image.toString("base64")}`;
}

async function resizeForEmbedding(
  buffer: Buffer,
  quality: number,
  maxDimension: number,
): Promise<Buffer> {
  return sharp(buffer, { animated: false })
    .rotate()
    .resize({
      width: maxDimension,
      height: maxDimension,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality, mozjpeg: true })
    .toBuffer();
}
