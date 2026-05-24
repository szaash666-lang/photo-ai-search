import { NextRequest, NextResponse } from "next/server";
import { generatePhotoTagsFromImage } from "@/lib/server/bailian";
import { deletePhotoAssets, readStoredFile } from "@/lib/server/files";
import { createEmbeddingDataUrl } from "@/lib/server/image";
import {
  appendTagsToPhotos,
  deletePhotoById,
  findPhotoById,
  replaceTagsForPhotos,
  setPhotoAutoTags,
  toPhotoSummary,
} from "@/lib/server/photos";
import { jsonError } from "@/lib/server/responses";
import type {
  BatchPhotosRequest,
  BatchSelectionActionResult,
  PhotoSummary,
} from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Partial<BatchPhotosRequest>;
    const parsed = normalizeBatchRequest(body);

    if (!parsed) {
      return jsonError(new Error("批量操作参数无效。"));
    }

    const result = await runBatchAction(parsed);
    return NextResponse.json(result);
  } catch (error) {
    return jsonError(error);
  }
}

async function runBatchAction(body: BatchPhotosRequest): Promise<BatchSelectionActionResult> {
  switch (body.action) {
    case "append-tags": {
      const photos = appendTagsToPhotos(body.photoIds, body.tags);
      return buildBatchResult(body.photoIds, photos);
    }
    case "replace-tags": {
      const photos = replaceTagsForPhotos(body.photoIds, body.tags);
      return buildBatchResult(body.photoIds, photos);
    }
    case "delete": {
      const photos = await deletePhotos(body.photoIds);
      return buildBatchResult(body.photoIds, photos);
    }
    case "auto-tag": {
      const photos = await autoTagPhotos(body.photoIds);
      return buildBatchResult(body.photoIds, photos);
    }
  }
}

async function deletePhotos(ids: string[]): Promise<PhotoSummary[]> {
  const deleted: PhotoSummary[] = [];

  for (const id of ids) {
    const photo = deletePhotoById(id);
    if (!photo) {
      continue;
    }
    await deletePhotoAssets(photo);
    deleted.push(toPhotoSummary(photo));
  }

  return deleted;
}

async function autoTagPhotos(ids: string[]): Promise<PhotoSummary[]> {
  const updated: PhotoSummary[] = [];

  for (const id of ids) {
    const photo = findPhotoById(id);
    if (!photo) {
      continue;
    }

    const buffer = await readStoredFile(photo.storagePath);
    const dataUrl = await createEmbeddingDataUrl(buffer);
    const generated = await generatePhotoTagsFromImage(dataUrl);
    const saved = setPhotoAutoTags(id, generated.tags, "done", {
      title: generated.titleSuggestion,
      description: generated.descriptionSuggestion,
    });

    if (saved) {
      updated.push(toPhotoSummary(saved));
    }
  }

  return updated;
}

function buildBatchResult(ids: string[], photos: PhotoSummary[]): BatchSelectionActionResult {
  const successIds = new Set(photos.map((photo) => photo.id));
  const failures = ids
    .filter((id) => !successIds.has(id))
    .map((photoId) => ({
      photoId,
      message: "照片不存在或处理失败。",
    }));

  return {
    total: ids.length,
    successCount: photos.length,
    failureCount: failures.length,
    failures,
    photos,
  };
}

function normalizeBatchRequest(input: Partial<BatchPhotosRequest>): BatchPhotosRequest | null {
  const photoIds = Array.isArray(input.photoIds)
    ? input.photoIds.map((id) => String(id).trim()).filter(Boolean)
    : [];

  if (!photoIds.length) {
    return null;
  }

  if (input.action === "append-tags" || input.action === "replace-tags") {
    const tags = Array.isArray(input.tags)
      ? input.tags.map((tag) => String(tag).trim()).filter(Boolean)
      : [];

    if (!tags.length) {
      return null;
    }

    return {
      action: input.action,
      photoIds,
      tags,
    };
  }

  if (input.action === "delete" || input.action === "auto-tag") {
    return {
      action: input.action,
      photoIds,
    };
  }

  return null;
}
