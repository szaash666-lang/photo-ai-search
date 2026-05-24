import { NextRequest, NextResponse } from "next/server";
import type { PhotoFilterInput } from "@/lib/types";
import { embedText } from "@/lib/server/bailian";
import { listPhotos, searchPhotosWithFilters } from "@/lib/server/photos";
import { jsonError } from "@/lib/server/responses";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      query?: unknown;
      limit?: unknown;
      filters?: PhotoFilterInput;
    };

    const query = typeof body.query === "string" ? body.query.trim() : "";
    const limit = normalizeLimit(body.limit);

    if (!query) {
      return jsonError(new Error("请输入检索文字。"));
    }

    if (listPhotos().length === 0) {
      return NextResponse.json({ results: [] });
    }

    const embedding = await embedText(query);
    const filters = body.filters && typeof body.filters === "object" ? body.filters : undefined;
    const results = searchPhotosWithFilters(embedding, limit, filters);

    return NextResponse.json({ results });
  } catch (error) {
    return jsonError(error);
  }
}

function normalizeLimit(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 40;
  }

  return Math.min(100, Math.max(1, Math.floor(value)));
}
