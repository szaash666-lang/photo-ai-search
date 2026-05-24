import { NextRequest, NextResponse } from "next/server";
import { embedImageDataUrl } from "@/lib/server/bailian";
import type { PhotoFilterInput } from "@/lib/types";
import { fileToBuffer, validateImageFile } from "@/lib/server/files";
import { createEmbeddingDataUrl } from "@/lib/server/image";
import { listPhotos, searchPhotosWithFilters } from "@/lib/server/photos";
import { jsonError } from "@/lib/server/responses";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("query");
    const limitValue = formData.get("limit");
    const filters = parseFilterInput(formData);

    if (!(file instanceof File)) {
      return jsonError(new Error("请选择一张用于检索的图片。"));
    }

    validateImageFile(file);

    if (listPhotos().length === 0) {
      return NextResponse.json({ results: [] });
    }

    const buffer = await fileToBuffer(file);
    const dataUrl = await createEmbeddingDataUrl(buffer);
    const embedding = await embedImageDataUrl(dataUrl);
    const results = searchPhotosWithFilters(embedding, normalizeLimit(limitValue), filters);

    return NextResponse.json({ results });
  } catch (error) {
    return jsonError(error);
  }
}

function parseFilterInput(formData: FormData): PhotoFilterInput {
  return {
    tags: splitCsv(formData.get("tags")),
    tagMode: parseTagMode(formData.get("tagMode")),
  };
}

function splitCsv(value: FormDataEntryValue | null): string[] | undefined {
  if (typeof value !== "string" || !value.trim()) {
    return undefined;
  }

  const items = value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  return items.length ? items : undefined;
}

function parseTagMode(value: FormDataEntryValue | null): PhotoFilterInput["tagMode"] {
  return value === "all" ? "all" : value === "any" ? "any" : undefined;
}

function normalizeLimit(value: FormDataEntryValue | null): number {
  if (typeof value !== "string") {
    return 40;
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return 40;
  }

  return Math.min(100, Math.max(1, Math.floor(parsed)));
}
