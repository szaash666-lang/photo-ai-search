import fs from "node:fs";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import type { Photo, PhotoDetail, PhotoFilterInput, PhotoSummary } from "@/lib/types";

const photoStore = vi.hoisted(() => ({
  photos: [] as Photo[],
}));

vi.mock("@/lib/server/photos", async () => {
  const { cosineSimilarity } = await import("@/lib/vector");

  function toPhotoSummary(photo: Photo): PhotoSummary {
    return {
      id: photo.id,
      filename: photo.filename,
      mimeType: photo.mimeType,
      sizeBytes: photo.sizeBytes,
      width: photo.width,
      height: photo.height,
      sha256: photo.sha256,
      storagePath: photo.storagePath,
      thumbPath: photo.thumbPath,
      createdAt: photo.createdAt,
      title: photo.title,
      description: photo.description,
      tags: photo.tags,
      capturedAt: photo.capturedAt,
      location: photo.location,
      autoTags: photo.autoTags,
      autoTagStatus: photo.autoTagStatus,
      imageUrl: `/api/photos/${photo.id}/asset?variant=original`,
      thumbUrl: `/api/photos/${photo.id}/asset?variant=thumb`,
    };
  }

  function toPhotoDetail(photo: Photo): PhotoDetail {
    return {
      ...toPhotoSummary(photo),
      metadata: {
        title: photo.title,
        description: photo.description,
        tags: photo.tags,
        capturedAt: photo.capturedAt,
        location: photo.location,
        autoTags: photo.autoTags,
        autoTagStatus: photo.autoTagStatus,
      },
    };
  }

  function matchesFilters(photo: Photo, filters?: PhotoFilterInput) {
    if (!filters) {
      return true;
    }

    if (filters.tags?.length) {
      const matched =
        filters.tagMode === "all"
          ? filters.tags.every((tag) => photo.tags.includes(tag))
          : filters.tags.some((tag) => photo.tags.includes(tag));
      if (!matched) {
        return false;
      }
    }

    return true;
  }

  return {
    findPhotoByHash: vi.fn((sha256: string) =>
      photoStore.photos.find((photo) => photo.sha256 === sha256),
    ),
    findPhotoById: vi.fn((id: string) => photoStore.photos.find((photo) => photo.id === id)),
    insertPhoto: vi.fn((photo: Omit<Photo, "createdAt"> & { createdAt?: string }) => {
      const saved = {
        ...photo,
        createdAt: photo.createdAt ?? new Date().toISOString(),
      };
      photoStore.photos.unshift(saved);
      return saved;
    }),
    listPhotos: vi.fn(() => photoStore.photos),
    filterPhotoCollection: vi.fn((photos: Photo[], filters?: PhotoFilterInput) =>
      photos.filter((photo) => matchesFilters(photo, filters)),
    ),
    searchPhotos: vi.fn((queryEmbedding: number[], limit = 40) =>
      photoStore.photos
        .map((photo) => ({
          photo: toPhotoSummary(photo),
          score: cosineSimilarity(queryEmbedding, photo.embedding),
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map((result, index) => ({ ...result, rank: index + 1 })),
    ),
    searchPhotosWithFilters: vi.fn((queryEmbedding: number[], limit = 40, filters?: PhotoFilterInput) =>
      photoStore.photos
        .filter((photo) => matchesFilters(photo, filters))
        .map((photo) => ({
          photo: toPhotoSummary(photo),
          score: cosineSimilarity(queryEmbedding, photo.embedding),
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map((result, index) => ({ ...result, rank: index + 1 })),
    ),
    getPhotoDetailById: vi.fn((id: string) => {
      const photo = photoStore.photos.find((item) => item.id === id);
      return photo ? toPhotoDetail(photo) : undefined;
    }),
    updatePhotoMetadata: vi.fn((id: string, input: Partial<Photo>) => {
      const photo = photoStore.photos.find((item) => item.id === id);
      if (!photo) {
        return undefined;
      }
      if (typeof input.title === "string") {
        photo.title = input.title;
      }
      if (typeof input.description === "string") {
        photo.description = input.description;
      }
      if (Array.isArray(input.tags)) {
        photo.tags = input.tags;
      }
      if ("capturedAt" in input) {
        photo.capturedAt = input.capturedAt ?? null;
      }
      if (typeof input.location === "string") {
        photo.location = input.location;
      }
      return photo;
    }),
    appendTagsToPhotos: vi.fn((ids: string[], tags: string[]) =>
      photoStore.photos
        .filter((photo) => ids.includes(photo.id))
        .map((photo) => {
          photo.tags = Array.from(new Set([...photo.tags, ...tags]));
          return toPhotoSummary(photo);
        }),
    ),
    replaceTagsForPhotos: vi.fn((ids: string[], tags: string[]) =>
      photoStore.photos
        .filter((photo) => ids.includes(photo.id))
        .map((photo) => {
          photo.tags = [...tags];
          return toPhotoSummary(photo);
        }),
    ),
    setPhotoAutoTags: vi.fn((
      id: string,
      tags: string[],
      status: Photo["autoTagStatus"],
      suggestions?: { title?: string; description?: string },
    ) => {
      const photo = photoStore.photos.find((item) => item.id === id);
      if (!photo) {
        return undefined;
      }
      photo.autoTags = tags;
      photo.autoTagStatus = status;
      if (suggestions?.title && !photo.title) {
        photo.title = suggestions.title;
      }
      if (suggestions?.description && !photo.description) {
        photo.description = suggestions.description;
      }
      return photo;
    }),
    deletePhotoById: vi.fn((id: string) => {
      const photo = photoStore.photos.find((item) => item.id === id);
      if (!photo) {
        return undefined;
      }
      photoStore.photos = photoStore.photos.filter((item) => item.id !== id);
      return photo;
    }),
    toPhotoSummary,
    toPhotoDetail,
  };
});

import { GET, POST } from "@/app/api/photos/route";
import { POST as batchPhotos } from "@/app/api/photos/batch/route";
import { DELETE as deletePhoto, PATCH as patchPhoto } from "@/app/api/photos/[id]/route";
import { POST as autoTagPhoto } from "@/app/api/photos/[id]/auto-tags/route";
import { POST as searchImage } from "@/app/api/search/image/route";
import { POST as searchText } from "@/app/api/search/text/route";

const docVector = makeVector(1, 0);
const queryVector = makeVector(1, 0);

describe("photo API", () => {
  beforeEach(() => {
    photoStore.photos = [];
    fs.rmSync("storage", { recursive: true, force: true });
    process.env.DASHSCOPE_API_KEY = "test-key";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        return new Response(JSON.stringify(bailianEmbeddingResponse(docVector)), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    photoStore.photos = [];
    fs.rmSync("storage", { recursive: true, force: true });
    delete process.env.DASHSCOPE_API_KEY;
  });

  it("indexes an uploaded photo and skips duplicates", async () => {
    const buffer = await samplePng();

    const firstResponse = await POST(makeUploadRequest(buffer, "beach.png"));
    const first = await firstResponse.json();

    expect(first.totalIndexed).toBe(1);
    expect(first.totalDuplicates).toBe(0);
    expect(fs.existsSync("storage/photos")).toBe(true);

    const duplicateResponse = await POST(makeUploadRequest(buffer, "beach-copy.png"));
    const duplicate = await duplicateResponse.json();

    expect(duplicate.totalIndexed).toBe(0);
    expect(duplicate.totalDuplicates).toBe(1);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("returns text search results with similarity scores", async () => {
    const buffer = await samplePng();
    await POST(makeUploadRequest(buffer, "red-shirt.png"));
    photoStore.photos[0].tags = ["人物"];

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        return new Response(JSON.stringify(bailianEmbeddingResponse(queryVector)), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    const response = await searchText(
      new Request("http://localhost/api/search/text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: "红色衣服", filters: { tags: ["人物"] } }),
      }) as never,
    );
    const data = await response.json();

    expect(data.results).toHaveLength(1);
    expect(data.results[0].rank).toBe(1);
    expect(data.results[0].score).toBeCloseTo(1);
  });

  it("lists indexed photos without embeddings", async () => {
    const buffer = await samplePng();
    await POST(makeUploadRequest(buffer, "library.png"));

    const response = await GET(new NextRequest("http://localhost/api/photos"));
    const data = await response.json();

    expect(data.photos).toHaveLength(1);
    expect(data.photos[0].embedding).toBeUndefined();
    expect(data.stats.indexedPhotos).toBe(1);
  });

  it("supports tagMode all in library listing", async () => {
    const buffer = await samplePng();
    await POST(makeUploadRequest(buffer, "library-a.png"));
    await POST(makeUploadRequest(await samplePng("#339966"), "library-b.png"));
    photoStore.photos[0].tags = ["海边", "日落"];
    photoStore.photos[1].tags = ["海边"];

    const response = await GET(
      new NextRequest("http://localhost/api/photos?tags=%E6%B5%B7%E8%BE%B9,%E6%97%A5%E8%90%BD&tagMode=all"),
    );
    const data = await response.json();

    expect(data.photos).toHaveLength(1);
    expect(data.photos[0].tags).toEqual(["海边", "日落"]);
  });

  it("updates metadata for a photo", async () => {
    const buffer = await samplePng();
    await POST(makeUploadRequest(buffer, "meta.png"));
    const photoId = photoStore.photos[0].id;

    const response = await patchPhoto(
      new Request(`http://localhost/api/photos/${photoId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "新的标题",
          tags: ["海边", "旅行"],
          location: "上海",
        }),
      }) as never,
      makeRouteContext(photoId),
    );
    const data = await response.json();

    expect(data.photo.metadata.title).toBe("新的标题");
    expect(data.photo.metadata.tags).toEqual(["海边", "旅行"]);
    expect(photoStore.photos[0].location).toBe("上海");
  });

  it("deletes a photo via detail route", async () => {
    const buffer = await samplePng();
    await POST(makeUploadRequest(buffer, "delete.png"));
    const photoId = photoStore.photos[0].id;

    const response = await deletePhoto(
      new Request(`http://localhost/api/photos/${photoId}`, {
        method: "DELETE",
      }) as never,
      makeRouteContext(photoId),
    );
    const data = await response.json();

    expect(data.deletedId).toBe(photoId);
    expect(photoStore.photos).toHaveLength(0);
  });

  it("supports batch tag updates", async () => {
    const buffer = await samplePng();
    await POST(makeUploadRequest(buffer, "batch.png"));
    const photoId = photoStore.photos[0].id;

    const response = await batchPhotos(
      new Request("http://localhost/api/photos/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "append-tags",
          photoIds: [photoId],
          tags: ["家庭", "周末"],
        }),
      }) as never,
    );
    const data = await response.json();

    expect(data.successCount).toBe(1);
    expect(photoStore.photos[0].tags).toEqual(["家庭", "周末"]);
  });

  it("generates auto tags for a single photo", async () => {
    const buffer = await samplePng();
    await POST(makeUploadRequest(buffer, "auto-tag.png"));
    const photoId = photoStore.photos[0].id;

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    tags: ["海边", "日落", "旅行"],
                    titleSuggestion: "海边日落",
                    descriptionSuggestion: "海边日落风景照",
                  }),
                },
              },
            ],
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        );
      }),
    );

    const response = await autoTagPhoto(
      new Request(`http://localhost/api/photos/${photoId}/auto-tags`, {
        method: "POST",
      }) as never,
      makeRouteContext(photoId),
    );
    const data = await response.json();

    expect(data.photo.metadata.autoTags).toEqual(["海边", "日落", "旅行"]);
    expect(data.photo.metadata.autoTagStatus).toBe("done");
    expect(data.photo.metadata.title).toBe("海边日落");
  });

  it("supports tagMode all in text search", async () => {
    await POST(makeUploadRequest(await samplePng(), "search-all-a.png"));
    await POST(makeUploadRequest(await samplePng("#4444aa"), "search-all-b.png"));
    photoStore.photos[0].tags = ["城市", "夜景"];
    photoStore.photos[1].tags = ["城市"];

    const response = await searchText(
      new Request("http://localhost/api/search/text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: "夜晚城市",
          filters: { tags: ["城市", "夜景"], tagMode: "all" },
        }),
      }) as never,
    );
    const data = await response.json();

    expect(data.results).toHaveLength(1);
    expect(data.results[0].photo.tags).toEqual(["城市", "夜景"]);
  });

  it("supports tagMode all in image search", async () => {
    const queryBuffer = await samplePng("#7f5af0");
    await POST(makeUploadRequest(await samplePng("#7f5af0"), "image-search-a.png"));
    await POST(makeUploadRequest(await samplePng("#aa8844"), "image-search-b.png"));
    photoStore.photos[0].tags = ["宠物", "猫"];
    photoStore.photos[1].tags = ["宠物"];

    const formData = new FormData();
    formData.append("query", new File([queryBuffer], "query.png", { type: "image/png" }));
    formData.append("tags", "宠物,猫");
    formData.append("tagMode", "all");

    const response = await searchImage(
      new Request("http://localhost/api/search/image", {
        method: "POST",
        body: formData,
      }) as never,
    );
    const data = await response.json();

    expect(data.results).toHaveLength(1);
    expect(data.results[0].photo.tags).toEqual(["宠物", "猫"]);
  });
});

function makeUploadRequest(buffer: Buffer, filename: string) {
  const body = new FormData();
  body.append("photos", new File([buffer], filename, { type: "image/png" }));

  return new Request("http://localhost/api/photos", {
    method: "POST",
    body,
  }) as never;
}

async function samplePng(color = "#c23a2b"): Promise<Buffer> {
  return sharp({
    create: {
      width: 16,
      height: 16,
      channels: 3,
      background: color,
    },
  })
    .png()
    .toBuffer();
}

function makeVector(first: number, second: number): number[] {
  return [first, second, ...Array.from({ length: 1022 }, () => 0)];
}

function bailianEmbeddingResponse(vector: number[]) {
  return {
    output: {
      embeddings: [
        {
          embedding: vector,
        },
      ],
    },
  };
}


function makeRouteContext(id: string) {
  return {
    params: Promise.resolve({ id }),
  };
}
