import type {
  AutoTagStatus,
  Photo,
  PhotoDetail,
  PhotoFilterInput,
  PhotoSummary,
  SearchResult,
  UpdatePhotoMetadataInput,
} from "../types";
import { cosineSimilarity } from "../vector";
import { getDb } from "./db";

type PhotoRow = {
  id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  width: number;
  height: number;
  sha256: string;
  storage_path: string;
  thumb_path: string;
  embedding_json: string;
  created_at: string;
  title: string;
  description: string;
  tags_json: string;
  captured_at: string | null;
  location: string;
  auto_tags_json: string;
  auto_tag_status: string;
};

type NewPhoto = Omit<Photo, "createdAt"> & {
  createdAt?: string;
};

export function insertPhoto(photo: NewPhoto): Photo {
  const createdAt = photo.createdAt ?? new Date().toISOString();

  getDb()
    .prepare(
      `
      INSERT INTO photos (
        id,
        filename,
        mime_type,
        size_bytes,
        width,
        height,
        sha256,
        storage_path,
        thumb_path,
        embedding_json,
        created_at,
        title,
        description,
        tags_json,
        captured_at,
        location,
        auto_tags_json,
        auto_tag_status
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    )
    .run(
      photo.id,
      photo.filename,
      photo.mimeType,
      photo.sizeBytes,
      photo.width,
      photo.height,
      photo.sha256,
      photo.storagePath,
      photo.thumbPath,
      JSON.stringify(photo.embedding),
      createdAt,
      photo.title,
      photo.description,
      JSON.stringify(normalizeTags(photo.tags)),
      photo.capturedAt,
      photo.location,
      JSON.stringify(normalizeTags(photo.autoTags)),
      photo.autoTagStatus,
    );

  return {
    ...photo,
    createdAt,
  };
}

export function findPhotoByHash(sha256: string): Photo | undefined {
  const row = getDb()
    .prepare("SELECT * FROM photos WHERE sha256 = ? LIMIT 1")
    .get(sha256) as PhotoRow | undefined;

  return row ? rowToPhoto(row) : undefined;
}

export function findPhotoById(id: string): Photo | undefined {
  const row = getDb()
    .prepare("SELECT * FROM photos WHERE id = ? LIMIT 1")
    .get(id) as PhotoRow | undefined;

  return row ? rowToPhoto(row) : undefined;
}

export function listPhotos(): Photo[] {
  const rows = getDb()
    .prepare("SELECT * FROM photos ORDER BY created_at DESC")
    .all() as PhotoRow[];

  return rows.map(rowToPhoto);
}

export function searchPhotos(queryEmbedding: number[], limit = 40): SearchResult[] {
  return searchPhotosWithFilters(queryEmbedding, limit);
}

export function searchPhotosWithFilters(
  queryEmbedding: number[],
  limit = 40,
  filters?: PhotoFilterInput,
): SearchResult[] {
  return listPhotos()
    .map((photo) => ({
      photo: toPhotoSummary(photo),
      score: cosineSimilarity(queryEmbedding, photo.embedding),
    }))
    .filter((result) => Number.isFinite(result.score))
    .sort((a, b) => b.score - a.score)
    .filter((result) => matchesFilters(result.photo, filters))
    .slice(0, limit)
    .map((result, index) => ({
      ...result,
      rank: index + 1,
    }));
}

export function filterPhotoCollection(photos: Photo[], filters?: PhotoFilterInput): Photo[] {
  return photos.filter((photo) => matchesFilters(photo, filters));
}

export function toPhotoSummary(photo: Photo): PhotoSummary {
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

export function toPhotoDetail(photo: Photo): PhotoDetail {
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

export function getPhotoDetailById(id: string): PhotoDetail | undefined {
  const photo = findPhotoById(id);
  return photo ? toPhotoDetail(photo) : undefined;
}

export function updatePhotoMetadata(id: string, input: UpdatePhotoMetadataInput): Photo | undefined {
  const photo = findPhotoById(id);
  if (!photo) {
    return undefined;
  }

  const updated: Photo = {
    ...photo,
    title: input.title ?? photo.title,
    description: input.description ?? photo.description,
    tags: input.tags ? normalizeTags(input.tags) : photo.tags,
    capturedAt: normalizeOptionalIso(input.capturedAt ?? photo.capturedAt),
    location: input.location ?? photo.location,
  };

  savePhotoMetadata(updated);
  return updated;
}

export function appendTagsToPhotos(ids: string[], tags: string[]): PhotoSummary[] {
  const nextTags = normalizeTags(tags);
  const updated: PhotoSummary[] = [];

  for (const id of ids) {
    const photo = findPhotoById(id);
    if (!photo) {
      continue;
    }
    photo.tags = normalizeTags([...photo.tags, ...nextTags]);
    savePhotoMetadata(photo);
    updated.push(toPhotoSummary(photo));
  }

  return updated;
}

export function replaceTagsForPhotos(ids: string[], tags: string[]): PhotoSummary[] {
  const nextTags = normalizeTags(tags);
  const updated: PhotoSummary[] = [];

  for (const id of ids) {
    const photo = findPhotoById(id);
    if (!photo) {
      continue;
    }
    photo.tags = nextTags;
    savePhotoMetadata(photo);
    updated.push(toPhotoSummary(photo));
  }

  return updated;
}

export function setPhotoAutoTags(
  id: string,
  tags: string[],
  status: AutoTagStatus,
  suggestions?: { title?: string; description?: string },
): Photo | undefined {
  const photo = findPhotoById(id);
  if (!photo) {
    return undefined;
  }

  photo.autoTags = normalizeTags(tags);
  photo.autoTagStatus = status;
  if (suggestions?.title && !photo.title) {
    photo.title = suggestions.title.trim();
  }
  if (suggestions?.description && !photo.description) {
    photo.description = suggestions.description.trim();
  }
  savePhotoMetadata(photo);
  return photo;
}

export function deletePhotoById(id: string): Photo | undefined {
  const photo = findPhotoById(id);
  if (!photo) {
    return undefined;
  }

  getDb().prepare("DELETE FROM photos WHERE id = ?").run(id);
  return photo;
}

export function deletePhotosByIds(ids: string[]): {
  deleted: PhotoSummary[];
  missingIds: string[];
} {
  const deleted: PhotoSummary[] = [];
  const missingIds: string[] = [];

  for (const id of ids) {
    const photo = deletePhotoById(id);
    if (photo) {
      deleted.push(toPhotoSummary(photo));
    } else {
      missingIds.push(id);
    }
  }

  return { deleted, missingIds };
}

function rowToPhoto(row: PhotoRow): Photo {
  return {
    id: row.id,
    filename: row.filename,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    width: row.width,
    height: row.height,
    sha256: row.sha256,
    storagePath: row.storage_path,
    thumbPath: row.thumb_path,
    embedding: JSON.parse(row.embedding_json) as number[],
    createdAt: row.created_at,
    title: row.title ?? "",
    description: row.description ?? "",
    tags: parseTags(row.tags_json),
    capturedAt: normalizeOptionalIso(row.captured_at),
    location: row.location ?? "",
    autoTags: parseTags(row.auto_tags_json),
    autoTagStatus: normalizeAutoTagStatus(row.auto_tag_status),
  };
}

function savePhotoMetadata(photo: Photo) {
  getDb()
    .prepare(
      `
      UPDATE photos
      SET
        title = ?,
        description = ?,
        tags_json = ?,
        captured_at = ?,
        location = ?,
        auto_tags_json = ?,
        auto_tag_status = ?
      WHERE id = ?
    `,
    )
    .run(
      photo.title,
      photo.description,
      JSON.stringify(normalizeTags(photo.tags)),
      normalizeOptionalIso(photo.capturedAt),
      photo.location,
      JSON.stringify(normalizeTags(photo.autoTags)),
      photo.autoTagStatus,
      photo.id,
    );
}

function parseTags(value: string | null | undefined): string[] {
  if (!value) {
    return [];
  }

  try {
    return normalizeTags(JSON.parse(value) as unknown[]);
  } catch {
    return [];
  }
}

function normalizeTags(tags: unknown[]): string[] {
  return Array.from(
    new Set(
      tags
        .map((tag) => (typeof tag === "string" ? tag.trim() : ""))
        .filter(Boolean),
    ),
  );
}

function normalizeOptionalIso(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date.toISOString();
}

function normalizeAutoTagStatus(value: string | null | undefined): AutoTagStatus {
  switch (value) {
    case "pending":
    case "done":
    case "failed":
      return value;
    default:
      return "idle";
  }
}

function matchesFilters(
  photo: Pick<
    Photo,
    | "tags"
    | "createdAt"
    | "capturedAt"
    | "mimeType"
    | "width"
    | "height"
    | "sizeBytes"
  >,
  filters?: PhotoFilterInput,
): boolean {
  if (!filters) {
    return true;
  }

  if (filters.tags?.length) {
    const tagSet = new Set(photo.tags.map((tag) => tag.toLowerCase()));
    const hasMatchedTag =
      filters.tagMode === "all"
        ? filters.tags.every((tag) => tagSet.has(tag.toLowerCase()))
        : filters.tags.some((tag) => tagSet.has(tag.toLowerCase()));
    if (!hasMatchedTag) {
      return false;
    }
  }

  return true;
}
