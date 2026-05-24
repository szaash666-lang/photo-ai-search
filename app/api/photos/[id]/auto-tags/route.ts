import { NextRequest, NextResponse } from "next/server";
import { generatePhotoTagsFromImage } from "@/lib/server/bailian";
import { readStoredFile } from "@/lib/server/files";
import { createEmbeddingDataUrl } from "@/lib/server/image";
import {
  findPhotoById,
  getPhotoDetailById,
  setPhotoAutoTags,
} from "@/lib/server/photos";
import { jsonError } from "@/lib/server/responses";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

export async function POST(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const photo = findPhotoById(id);

    if (!photo) {
      return jsonError(new Error("照片不存在。"), 404);
    }

    const buffer = await readStoredFile(photo.storagePath);
    const dataUrl = await createEmbeddingDataUrl(buffer);
    const generated = await generatePhotoTagsFromImage(dataUrl);
    const updated = setPhotoAutoTags(id, generated.tags, "done", {
      title: generated.titleSuggestion,
      description: generated.descriptionSuggestion,
    });

    if (!updated) {
      return jsonError(new Error("自动标签保存失败。"), 500);
    }

    return NextResponse.json({
      photo: getPhotoDetailById(id),
    });
  } catch (error) {
    return jsonError(error);
  }
}
