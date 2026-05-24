import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import type { PhotoFilterInput } from "@/lib/types";
import { extensionForMime } from "@/lib/server/config";
import { embedImageDocumentDataUrl } from "@/lib/server/bailian";
import { ensureStorageDirs, fileToBuffer, hashBuffer, validateImageFile, writeStoredFile } from "@/lib/server/files";
import { createEmbeddingDataUrl, createThumbnail, readImageInfo } from "@/lib/server/image";
import {
  filterPhotoCollection,
  findPhotoByHash,
  insertPhoto,
  listPhotos,
  toPhotoSummary,
} from "@/lib/server/photos";
import { jsonError } from "@/lib/server/responses";
import type { UploadItemResult, UploadResponse } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const filters = parseFilterInput(request.nextUrl.searchParams);
  const photos = filterPhotoCollection(listPhotos(), filters).map(toPhotoSummary);

  return NextResponse.json({
    photos,
    stats: {
      totalPhotos: photos.length,
      indexedPhotos: photos.length,
    },
  });
}

export async function POST(request: NextRequest) {
  try {
    await ensureStorageDirs();

    const formData = await request.formData();
    const files = formData
      .getAll("photos")
      .filter((value): value is File => value instanceof File);

    if (files.length === 0) {
      return jsonError(new Error("请选择至少一张照片。"));
    }

    const results: UploadItemResult[] = [];

    for (const file of files) {
      results.push(await indexPhoto(file));
    }

    const response: UploadResponse = {
      results,
      totalIndexed: results.filter((result) => result.status === "indexed").length,
      totalDuplicates: results.filter((result) => result.status === "duplicate").length,
      totalFailed: results.filter((result) => result.status === "failed").length,
    };

    return NextResponse.json(response);
  } catch (error) {
    return jsonError(error);
  }
}

async function indexPhoto(file: File): Promise<UploadItemResult> {
  try {
    validateImageFile(file);

    const buffer = await fileToBuffer(file);
    const sha256 = hashBuffer(buffer);
    const duplicate = findPhotoByHash(sha256);

    if (duplicate) {
      return {
        filename: file.name,
        status: "duplicate",
        photo: toPhotoSummary(duplicate),
        message: "已存在相同照片，跳过索引。",
      };
    }

    const info = await readImageInfo(buffer);
    const embeddingDataUrl = await createEmbeddingDataUrl(buffer);
    const embedding = await embedImageDocumentDataUrl(embeddingDataUrl);
    const thumbBuffer = await createThumbnail(buffer);

    const id = crypto.randomUUID();
    const extension = extensionForMime(file.type);
    const storagePath = `storage/photos/${id}.${extension}`;
    const thumbPath = `storage/thumbs/${id}.jpg`;

    await Promise.all([
      writeStoredFile(storagePath, buffer),
      writeStoredFile(thumbPath, thumbBuffer),
    ]);

    const photo = insertPhoto({
      id,
      filename: file.name || `${id}.${extension}`,
      mimeType: file.type,
      sizeBytes: file.size,
      width: info.width,
      height: info.height,
      sha256,
      storagePath,
      thumbPath,
      embedding,
      title: "",
      description: "",
      tags: [],
      capturedAt: null,
      location: "",
      autoTags: [],
      autoTagStatus: "idle",
    });

    return {
      filename: file.name,
      status: "indexed",
      photo: toPhotoSummary(photo),
      message: "已完成索引。",
    };
  } catch (error) {
    return {
      filename: file.name,
      status: "failed",
      message: error instanceof Error ? error.message : "索引失败。",
    };
  }
}

function parseFilterInput(searchParams: URLSearchParams): PhotoFilterInput {
  return {
    tags: splitCsv(searchParams.get("tags")),
    tagMode: parseTagMode(searchParams.get("tagMode")),
  };
}

function splitCsv(value: string | null): string[] | undefined {
  if (!value) {
    return undefined;
  }

  const items = value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  return items.length ? items : undefined;
}


function parseTagMode(value: string | null): PhotoFilterInput["tagMode"] {
  return value === "all" ? "all" : value === "any" ? "any" : undefined;
}
