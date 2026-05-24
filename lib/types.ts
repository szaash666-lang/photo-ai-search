export type AutoTagStatus = "idle" | "pending" | "done" | "failed";

export type PhotoMetadata = {
  title: string;
  description: string;
  tags: string[];
  capturedAt: string | null;
  location: string;
  autoTags: string[];
  autoTagStatus: AutoTagStatus;
};

export type Photo = PhotoMetadata & {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  sha256: string;
  storagePath: string;
  thumbPath: string;
  embedding: number[];
  createdAt: string;
};

export type PhotoSummary = Omit<Photo, "embedding"> & {
  imageUrl: string;
  thumbUrl: string;
};

export type PhotoDetail = PhotoSummary & {
  metadata: PhotoMetadata;
};

export type SearchResult = {
  photo: PhotoSummary;
  score: number;
  rank: number;
};

export type UploadItemResult = {
  filename: string;
  status: "indexed" | "duplicate" | "failed";
  photo?: PhotoSummary;
  message?: string;
};

export type UploadResponse = {
  results: UploadItemResult[];
  totalIndexed: number;
  totalDuplicates: number;
  totalFailed: number;
};

export type PhotoFilterInput = {
  tags?: string[];
  tagMode?: "any" | "all";
};

export type UpdatePhotoMetadataInput = {
  title?: string;
  description?: string;
  tags?: string[];
  capturedAt?: string | null;
  location?: string;
};

export type BatchActionFailure = {
  photoId: string;
  message: string;
};

export type BatchSelectionActionResult = {
  total: number;
  successCount: number;
  failureCount: number;
  failures: BatchActionFailure[];
  photos?: PhotoSummary[];
};

export type BatchDeleteRequest = {
  action: "delete";
  photoIds: string[];
};

export type BatchTagUpdateRequest = {
  action: "append-tags" | "replace-tags";
  photoIds: string[];
  tags: string[];
};

export type BatchAutoTagRequest = {
  action: "auto-tag";
  photoIds: string[];
};

export type BatchPhotosRequest =
  | BatchDeleteRequest
  | BatchTagUpdateRequest
  | BatchAutoTagRequest;

export type GeneratedPhotoTags = {
  tags: string[];
  titleSuggestion?: string;
  descriptionSuggestion?: string;
};

export type UploadProgressItem = {
  filename: string;
  status: "pending" | "uploading" | "indexed" | "duplicate" | "failed";
  message?: string;
};

export type UploadProgressSummary = {
  totalCount: number;
  completedCount: number;
  indexedCount: number;
  duplicateCount: number;
  failedCount: number;
  currentFileName: string | null;
  percent: number;
};
