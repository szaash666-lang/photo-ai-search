import { NextRequest, NextResponse } from "next/server";
import { readStoredFile } from "@/lib/server/files";
import { findPhotoById } from "@/lib/server/photos";
import { jsonError } from "@/lib/server/responses";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const photo = findPhotoById(id);

    if (!photo) {
      return jsonError(new Error("照片不存在。"), 404);
    }

    const variant = request.nextUrl.searchParams.get("variant");
    const isThumb = variant !== "original";
    const buffer = await readStoredFile(isThumb ? photo.thumbPath : photo.storagePath);

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": isThumb ? "image/jpeg" : photo.mimeType,
        "Cache-Control": "private, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    return jsonError(error, 500);
  }
}
