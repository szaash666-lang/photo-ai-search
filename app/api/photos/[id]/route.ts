import { NextRequest, NextResponse } from "next/server";
import { deletePhotoAssets } from "@/lib/server/files";
import {
  deletePhotoById,
  getPhotoDetailById,
  updatePhotoMetadata,
} from "@/lib/server/photos";
import { jsonError } from "@/lib/server/responses";
import type { UpdatePhotoMetadataInput } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const photo = getPhotoDetailById(id);

    if (!photo) {
      return jsonError(new Error("照片不存在。"), 404);
    }

    return NextResponse.json({ photo });
  } catch (error) {
    return jsonError(error, 500);
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as UpdatePhotoMetadataInput;
    const photo = updatePhotoMetadata(id, normalizeUpdateInput(body));

    if (!photo) {
      return jsonError(new Error("照片不存在。"), 404);
    }

    return NextResponse.json({ photo: getPhotoDetailById(id) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const photo = deletePhotoById(id);

    if (!photo) {
      return jsonError(new Error("照片不存在。"), 404);
    }

    await deletePhotoAssets(photo);

    return NextResponse.json({ deletedId: id });
  } catch (error) {
    return jsonError(error);
  }
}

function normalizeUpdateInput(input: UpdatePhotoMetadataInput): UpdatePhotoMetadataInput {
  return {
    title: typeof input.title === "string" ? input.title.trim() : input.title,
    description: typeof input.description === "string" ? input.description.trim() : input.description,
    tags: Array.isArray(input.tags)
      ? input.tags.map((tag) => String(tag).trim()).filter(Boolean)
      : input.tags,
    capturedAt:
      typeof input.capturedAt === "string"
        ? input.capturedAt.trim() || null
        : input.capturedAt,
    location: typeof input.location === "string" ? input.location.trim() : input.location,
  };
}
