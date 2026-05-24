"use client";

import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileImage,
  Filter,
  ImagePlus,
  Images,
  Loader2,
  Save,
  Sparkles,
  SquareCheckBig,
  Tags,
  Trash2,
  RotateCcw,
  Search,
  Upload,
  X,
} from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  BatchSelectionActionResult,
  PhotoDetail,
  PhotoFilterInput,
  PhotoSummary,
  SearchResult,
  UploadProgressSummary,
  UploadResponse,
} from "@/lib/types";

type PhotosResponse = {
  photos: PhotoSummary[];
  stats: {
    totalPhotos: number;
    indexedPhotos: number;
  };
};

type SearchResponse = {
  results: SearchResult[];
};

type PhotoDetailResponse = {
  photo: PhotoDetail;
};

type Notice = {
  type: "info" | "error";
  text: string;
};

type VisibleResult = {
  photo: PhotoSummary;
  score?: number;
  rank?: number;
};

type FilterFormState = {
  tags: string;
  tagMode: "any" | "all";
};

const DEFAULT_FILTERS: FilterFormState = {
  tags: "",
  tagMode: "any",
};

const EMPTY_PROGRESS: UploadProgressSummary = {
  totalCount: 0,
  completedCount: 0,
  indexedCount: 0,
  duplicateCount: 0,
  failedCount: 0,
  currentFileName: null,
  percent: 0,
};

export default function Home() {
  return (
    <Suspense fallback={<main className="app-shell"><div className="empty-state"><span className="spinner dark" /></div></main>}>
      <HomeContent />
    </Suspense>
  );
}

function HomeContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlFilters = useMemo(() => parseFiltersFromSearchParams(searchParams), [searchParams]);
  const [photos, setPhotos] = useState<PhotoSummary[]>([]);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [queryFile, setQueryFile] = useState<File | null>(null);
  const [textQuery, setTextQuery] = useState("");
  const [draftFilters, setDraftFilters] = useState<FilterFormState>(urlFilters);
  const [appliedFilters, setAppliedFilters] = useState<FilterFormState>(urlFilters);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [isSavingDetail, setIsSavingDetail] = useState(false);
  const [isBatchWorking, setIsBatchWorking] = useState(false);
  const [autoTagOnUpload, setAutoTagOnUpload] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<UploadProgressSummary>(EMPTY_PROGRESS);
  const [viewMode, setViewMode] = useState<"library" | "search">("library");
  const [resultTitle, setResultTitle] = useState("照片库");
  const [searchSession, setSearchSession] = useState<
    | {
        type: "text";
        query: string;
      }
    | {
        type: "image";
        filename: string;
      }
    | null
  >(null);
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<string[]>([]);
  const [batchTagsInput, setBatchTagsInput] = useState("");
  const [activePhotoId, setActivePhotoId] = useState<string | null>(null);
  const [detailPhoto, setDetailPhoto] = useState<PhotoDetail | null>(null);
  const [detailTagsInput, setDetailTagsInput] = useState("");
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const queryInputRef = useRef<HTMLInputElement | null>(null);
  const searchSessionRef = useRef(searchSession);
  const queryFileRef = useRef<File | null>(queryFile);
  const runTextSearchRef = useRef<((query: string, options?: { silent?: boolean }) => Promise<void>) | null>(null);
  const runImageSearchRef = useRef<((options?: { silent?: boolean }) => Promise<void>) | null>(null);

  useEffect(() => {
    setDraftFilters(urlFilters);
    setAppliedFilters(urlFilters);
  }, [urlFilters]);

  useEffect(() => {
    searchSessionRef.current = searchSession;
  }, [searchSession]);

  useEffect(() => {
    queryFileRef.current = queryFile;
  }, [queryFile]);

  const fetchPhotos = useCallback(async () => {
    setIsLoadingLibrary(true);
    try {
      const data = await apiJson<PhotosResponse>(`/api/photos${buildPhotoQuery(appliedFilters)}`);
      setPhotos(data.photos);
    } catch (error) {
      setNotice({
        type: "error",
        text: messageFromError(error),
      });
    } finally {
      setIsLoadingLibrary(false);
    }
  }, [appliedFilters]);

  useEffect(() => {
    if (viewMode === "library") {
      void fetchPhotos();
    }
  }, [fetchPhotos, viewMode]);

  useEffect(() => {
    if (viewMode !== "search") {
      return;
    }

    const currentSession = searchSessionRef.current;
    if (!currentSession) {
      return;
    }

    if (currentSession.type === "text") {
      void runTextSearchRef.current?.(currentSession.query, { silent: true });
      return;
    }

    if (queryFileRef.current) {
      void runImageSearchRef.current?.({ silent: true });
    }
  }, [appliedFilters, viewMode]);

  const visibleResults = useMemo<VisibleResult[]>(() => {
    if (viewMode === "search") {
      return results;
    }

    return photos.map((photo, index) => ({
      photo,
      rank: index + 1,
    }));
  }, [photos, results, viewMode]);

  const indexedCount = photos.length;
  const isBusy = isUploading || isSearching || isLoadingLibrary;
  const visiblePhotoIds = visibleResults.map((item) => item.photo.id);
  const selectedVisibleCount = visiblePhotoIds.filter((id) => selectedPhotoIds.includes(id)).length;
  const hasActiveFilters = Boolean(buildPhotoQuery(appliedFilters));
  const hasPendingTagChanges = normalizeTagString(draftFilters.tags) !== normalizeTagString(appliedFilters.tags);
  const activeFilterChips = useMemo(
    () => buildFilterChips(appliedFilters),
    [appliedFilters],
  );

  async function handleUpload() {
    if (selectedFiles.length === 0) {
      setNotice({ type: "error", text: "请选择要上传的照片。" });
      return;
    }

    setIsUploading(true);
    setUploadProgress({
      ...EMPTY_PROGRESS,
      totalCount: selectedFiles.length,
    });
    setNotice({ type: "info", text: "正在上传并建立语义索引。" });

    try {
      let indexedCount = 0;
      let duplicateCount = 0;
      let failedCount = 0;

      for (const [index, file] of selectedFiles.entries()) {
        setUploadProgress((current) => ({
          ...current,
          currentFileName: file.name,
          percent: Math.round((index / selectedFiles.length) * 100),
        }));

        try {
          const body = new FormData();
          body.append("photos", file);
          const data = await apiJson<UploadResponse>("/api/photos", {
            method: "POST",
            body,
          });
          const first = data.results[0];
          indexedCount += data.totalIndexed;
          duplicateCount += data.totalDuplicates;
          failedCount += data.totalFailed;

          if (autoTagOnUpload && first?.status === "indexed" && first.photo) {
            await apiJson(`/api/photos/${first.photo.id}/auto-tags`, { method: "POST" });
          }
        } catch (error) {
          failedCount += 1;
          setNotice({
            type: "error",
            text: messageFromError(error),
          });
        } finally {
          const completedCount = index + 1;
          setUploadProgress({
            totalCount: selectedFiles.length,
            completedCount,
            indexedCount,
            duplicateCount,
            failedCount,
            currentFileName: file.name,
            percent: Math.round((completedCount / selectedFiles.length) * 100),
          });
        }
      }

      setSelectedFiles([]);
      if (uploadInputRef.current) {
        uploadInputRef.current.value = "";
      }
      await fetchPhotos();
      setViewMode("library");
      setResultTitle("照片库");
      setNotice({
        type: failedCount > 0 ? "error" : "info",
        text: `索引 ${indexedCount} 张，跳过重复 ${duplicateCount} 张，失败 ${failedCount} 张。`,
      });
    } catch (error) {
      setNotice({
        type: "error",
        text: messageFromError(error),
      });
    } finally {
      setIsUploading(false);
    }
  }

  async function runTextSearch(query: string, options?: { silent?: boolean }) {
    const trimmedQuery = query.trim();

    if (!trimmedQuery) {
      if (!options?.silent) {
        setNotice({ type: "error", text: "请输入检索文字。" });
      }
      return;
    }

    setIsSearching(true);
    if (!options?.silent) {
      setNotice({ type: "info", text: "正在匹配照片语义。" });
    }

    try {
      const data = await apiJson<SearchResponse>("/api/search/text", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query: trimmedQuery, limit: 60, filters: toPhotoFilterInput(appliedFilters) }),
      });
      setResults(data.results);
      setViewMode("search");
      setResultTitle(`文字检索：${trimmedQuery}`);
      setSearchSession({ type: "text", query: trimmedQuery });
      if (!options?.silent) {
        setNotice(
          data.results.length
            ? {
                type: "info",
                text: hasActiveFilters
                  ? `找到 ${data.results.length} 张候选照片，已应用高级筛选。`
                  : `找到 ${data.results.length} 张候选照片。`,
              }
            : {
                type: "info",
                text: hasActiveFilters ? "没有找到匹配结果，可能被当前筛选条件过滤。" : "没有找到匹配照片。",
              },
        );
      }
    } catch (error) {
      if (!options?.silent) {
        setNotice({
          type: "error",
          text: messageFromError(error),
        });
      }
    } finally {
      setIsSearching(false);
    }
  }

  async function handleTextSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runTextSearch(textQuery);
  }

  async function runImageSearch(options?: { silent?: boolean }) {
    const currentQueryFile = queryFileRef.current;
    if (!currentQueryFile) {
      if (!options?.silent) {
        setNotice({ type: "error", text: "请选择一张查询图片。" });
      }
      return;
    }

    setIsSearching(true);
    if (!options?.silent) {
      setNotice({ type: "info", text: "正在用图片检索照片库。" });
    }

    const body = new FormData();
    body.append("query", currentQueryFile);
    body.append("limit", "60");
    appendFilterFormData(body, appliedFilters);

    try {
      const data = await apiJson<SearchResponse>("/api/search/image", {
        method: "POST",
        body,
      });
      setResults(data.results);
      setViewMode("search");
      setResultTitle(`图片检索：${currentQueryFile.name}`);
      setSearchSession({ type: "image", filename: currentQueryFile.name });
      if (!options?.silent) {
        setNotice(
          data.results.length
            ? {
                type: "info",
                text: hasActiveFilters
                  ? `找到 ${data.results.length} 张候选照片，已应用高级筛选。`
                  : `找到 ${data.results.length} 张候选照片。`,
              }
            : {
                type: "info",
                text: hasActiveFilters ? "没有找到匹配结果，可能被当前筛选条件过滤。" : "没有找到匹配照片。",
              },
        );
      }
    } catch (error) {
      if (!options?.silent) {
        setNotice({
          type: "error",
          text: messageFromError(error),
        });
      }
    } finally {
      setIsSearching(false);
    }
  }

  async function handleImageSearch() {
    await runImageSearch();
  }

  runTextSearchRef.current = runTextSearch;
  runImageSearchRef.current = runImageSearch;

  function resetToLibrary() {
    setViewMode("library");
    setResults([]);
    setResultTitle("照片库");
    setSearchSession(null);
    setNotice(null);
  }

  async function openDetail(id: string) {
    try {
      const data = await apiJson<PhotoDetailResponse>(`/api/photos/${id}`);
      setDetailPhoto(data.photo);
      setDetailTagsInput(data.photo.metadata.tags.join(", "));
      setActivePhotoId(id);
    } catch (error) {
      setNotice({ type: "error", text: messageFromError(error) });
    }
  }

  function closeDetail() {
    setActivePhotoId(null);
    setDetailPhoto(null);
    setDetailTagsInput("");
  }

  function toggleSelectedPhoto(id: string) {
    setSelectedPhotoIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  function toggleSelectVisible() {
    if (selectedVisibleCount === visiblePhotoIds.length && visiblePhotoIds.length > 0) {
      setSelectedPhotoIds((current) => current.filter((id) => !visiblePhotoIds.includes(id)));
      return;
    }

    setSelectedPhotoIds((current) =>
      Array.from(new Set([...current, ...visiblePhotoIds])),
    );
  }

  async function handleSaveDetail() {
    if (!detailPhoto) {
      return;
    }

    setIsSavingDetail(true);
    try {
      const payload = {
        title: detailPhoto.metadata.title,
        description: detailPhoto.metadata.description,
        tags: splitTags(detailTagsInput),
        capturedAt: detailPhoto.metadata.capturedAt,
        location: detailPhoto.metadata.location,
      };
      const data = await apiJson<PhotoDetailResponse>(`/api/photos/${detailPhoto.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      applyPhotoUpdate(data.photo);
      setDetailPhoto(data.photo);
      setDetailTagsInput(data.photo.metadata.tags.join(", "));
      setNotice({ type: "info", text: "照片信息已保存。" });
    } catch (error) {
      setNotice({ type: "error", text: messageFromError(error) });
    } finally {
      setIsSavingDetail(false);
    }
  }

  async function handleDeletePhoto(id: string) {
    if (!window.confirm("确认删除这张照片吗？原图、缩略图和索引都会一起删除。")) {
      return;
    }

    try {
      await apiJson(`/api/photos/${id}`, { method: "DELETE" });
      removePhotoFromState(id);
      setSelectedPhotoIds((current) => current.filter((item) => item !== id));
      if (detailPhoto?.id === id) {
        closeDetail();
      }
      setNotice({ type: "info", text: "照片已删除。" });
    } catch (error) {
      setNotice({ type: "error", text: messageFromError(error) });
    }
  }

  async function handleGenerateTags(id: string) {
    try {
      const data = await apiJson<PhotoDetailResponse>(`/api/photos/${id}/auto-tags`, {
        method: "POST",
      });
      if (data.photo) {
        applyPhotoUpdate(data.photo);
        setDetailPhoto(data.photo);
        setDetailTagsInput(data.photo.metadata.tags.join(", "));
      }
      setNotice({ type: "info", text: "已完成自动标签。" });
    } catch (error) {
      setNotice({ type: "error", text: messageFromError(error) });
    }
  }

  async function handleBatchAction(
    body: Record<string, unknown>,
    successMessage: string,
  ) {
    if (selectedPhotoIds.length === 0) {
      setNotice({ type: "error", text: "请先选择照片。" });
      return;
    }

    setIsBatchWorking(true);
    try {
      const response = await apiJson<BatchSelectionActionResult>("/api/photos/batch", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          photoIds: selectedPhotoIds,
          ...body,
        }),
      });

      if (body.action === "delete") {
        response.photos?.forEach((photo) => removePhotoFromState(photo.id));
      } else {
        response.photos?.forEach((photo) => replacePhotoSummary(photo));
      }

      setSelectedPhotoIds([]);
      setBatchTagsInput("");
      setViewMode("library");
      setResults([]);
      setResultTitle("照片库");
      await fetchPhotos();

      const suffix = response.failureCount
        ? `，失败 ${response.failureCount} 张`
        : "";
      setNotice({
        type: response.failureCount ? "error" : "info",
        text: `${successMessage}，成功 ${response.successCount} 张${suffix}。`,
      });
    } catch (error) {
      setNotice({ type: "error", text: messageFromError(error) });
    } finally {
      setIsBatchWorking(false);
    }
  }

  function applyPhotoUpdate(photo: PhotoDetail) {
    replacePhotoSummary(photo);
  }

  function syncFiltersToUrl(nextFilters: FilterFormState) {
    const query = buildPhotoQuery(nextFilters);
    router.replace(query ? `${pathname}${query}` : pathname, { scroll: false });
  }

  function applyNextAppliedFilters(nextFilters: FilterFormState) {
    setAppliedFilters(nextFilters);
    syncFiltersToUrl(nextFilters);
  }

  function updateRealtimeFilters(
    updater: (current: FilterFormState) => FilterFormState,
  ) {
    setDraftFilters((currentDraft) => {
      const nextDraft = updater(currentDraft);
      const nextApplied = {
        ...nextDraft,
        tags: appliedFilters.tags,
      };
      applyNextAppliedFilters(nextApplied);
      return nextDraft;
    });
  }

  function applyTagFilters() {
    const normalizedTags = normalizeTagString(draftFilters.tags);
    const nextFilters = {
      ...draftFilters,
      tags: normalizedTags,
    };
    setDraftFilters(nextFilters);
    applyNextAppliedFilters(nextFilters);
  }

  function clearFilters() {
    setDraftFilters(DEFAULT_FILTERS);
    applyNextAppliedFilters(DEFAULT_FILTERS);
  }

  function removeAppliedFilter(chipId: string) {
    const next = { ...appliedFilters };

    switch (chipId) {
      case "tags":
        next.tags = "";
        break;
      case "tagMode":
        next.tagMode = "any";
        break;
      default:
        return;
    }

    setDraftFilters(next);
    applyNextAppliedFilters(next);
  }

  function replacePhotoSummary(nextPhoto: PhotoSummary) {
    setPhotos((current) => current.map((photo) => (photo.id === nextPhoto.id ? nextPhoto : photo)));
    setResults((current) =>
      current.map((result) =>
        result.photo.id === nextPhoto.id ? { ...result, photo: nextPhoto } : result,
      ),
    );
  }

  function removePhotoFromState(id: string) {
    setPhotos((current) => current.filter((photo) => photo.id !== id));
    setResults((current) => current.filter((result) => result.photo.id !== id));
  }

  return (
    <main className="app-shell">
      <div className="workspace">
        <aside className="sidebar">
          <div className="brand-row">
            <div className="brand-mark" aria-hidden="true">
              <Images size={22} />
            </div>
            <div>
              <h1>照片语义检索</h1>
              <p>本地照片库</p>
            </div>
          </div>

          <section className="section">
            <h2 className="section-title">
              <Upload size={16} />
              上传照片
            </h2>
            <label className="dropzone">
              <input
                ref={uploadInputRef}
                accept="image/jpeg,image/png,image/webp,image/gif"
                multiple
                type="file"
                onChange={(event) => setSelectedFiles(Array.from(event.target.files ?? []))}
              />
              <ImagePlus size={26} />
              <strong>{selectedFiles.length ? `已选择 ${selectedFiles.length} 张` : "选择照片"}</strong>
              <span>JPEG、PNG、WebP、GIF</span>
            </label>
            {selectedFiles.length > 0 ? (
              <div className="selected-file">
                <span>{formatFileSelection(selectedFiles)}</span>
                <button
                  aria-label="清空上传选择"
                  className="icon-button"
                  title="清空"
                  type="button"
                  onClick={() => {
                    setSelectedFiles([]);
                    if (uploadInputRef.current) {
                      uploadInputRef.current.value = "";
                    }
                  }}
                >
                  <X size={16} />
                </button>
              </div>
            ) : null}
            <label className="toggle-row">
              <input
                checked={autoTagOnUpload}
                type="checkbox"
                onChange={(event) => setAutoTagOnUpload(event.target.checked)}
              />
              <span>上传后自动标签</span>
            </label>
            <button
              className="primary-button"
              disabled={isUploading || selectedFiles.length === 0}
              type="button"
              onClick={handleUpload}
            >
              {isUploading ? <span className="spinner" /> : <Upload size={17} />}
              建立索引
            </button>
            {uploadProgress.totalCount > 0 ? (
              <div className="progress-card">
                <div className="progress-label">
                  <strong>
                    {uploadProgress.completedCount}/{uploadProgress.totalCount}
                  </strong>
                  <span>{uploadProgress.currentFileName ?? "等待开始"}</span>
                </div>
                <div className="progress-track">
                  <div
                    className="progress-bar"
                    style={{ width: `${uploadProgress.percent}%` }}
                  />
                </div>
                <div className="progress-meta">
                  <span>索引 {uploadProgress.indexedCount}</span>
                  <span>重复 {uploadProgress.duplicateCount}</span>
                  <span>失败 {uploadProgress.failedCount}</span>
                </div>
              </div>
            ) : null}
          </section>

          <section className="section">
            <h2 className="section-title">
              <Search size={16} />
              文字检索
            </h2>
            <form className="search-form" onSubmit={handleTextSearch}>
              <input
                className="text-input"
                placeholder="海边、红色衣服、会议白板..."
                type="search"
                value={textQuery}
                onChange={(event) => setTextQuery(event.target.value)}
              />
              <button className="secondary-button" disabled={isSearching} type="submit">
                {isSearching ? <Loader2 size={16} /> : <Search size={16} />}
                搜索
              </button>
            </form>
          </section>

          <section className="section">
            <h2 className="section-title">
              <FileImage size={16} />
              图片检索
            </h2>
            <label className="dropzone">
              <input
                ref={queryInputRef}
                accept="image/jpeg,image/png,image/webp,image/gif"
                type="file"
                onChange={(event) => setQueryFile(event.target.files?.[0] ?? null)}
              />
              <FileImage size={26} />
              <strong>{queryFile ? "已选择查询图" : "选择查询图"}</strong>
              <span>{queryFile ? queryFile.name : "不会保存查询图片"}</span>
            </label>
            {queryFile ? (
              <div className="selected-file">
                <span>{formatBytes(queryFile.size)}</span>
                <button
                  aria-label="清空查询图片"
                  className="icon-button"
                  title="清空"
                  type="button"
                  onClick={() => {
                    setQueryFile(null);
                    if (queryInputRef.current) {
                      queryInputRef.current.value = "";
                    }
                  }}
                >
                  <X size={16} />
                </button>
              </div>
            ) : null}
            <button
              className="primary-button"
              disabled={isSearching || !queryFile}
              type="button"
              onClick={handleImageSearch}
            >
              {isSearching ? <span className="spinner" /> : <Search size={17} />}
              以图搜图
            </button>
          </section>

          <section className="section">
            <h2 className="section-title">
              <CheckCircle2 size={16} />
              索引状态
            </h2>
            <div className="stats-grid">
              <div className="stat">
                <strong>{indexedCount}</strong>
                <span>照片</span>
              </div>
              <div className="stat">
                <strong>{isBusy ? "运行中" : "就绪"}</strong>
                <span>状态</span>
              </div>
            </div>
            {notice ? (
              <div className={`status ${notice.type === "error" ? "error" : ""}`}>
                {notice.type === "error" ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
                <span>{notice.text}</span>
              </div>
            ) : null}
          </section>
        </aside>

        <section className="results-panel">
          <header className="results-header">
            <div>
              <h2>{resultTitle}</h2>
              <p>
                {viewMode === "search"
                  ? "按语义相似度排序，可叠加高级筛选"
                  : "按上传时间排序，可进行批量管理"}
              </p>
            </div>
            <div className="result-meta">
              <span className="pill">
                <Images size={14} />
                {visibleResults.length} 项
              </span>
              <button className="secondary-button" type="button" onClick={toggleSelectVisible}>
                <SquareCheckBig size={16} />
                {selectedVisibleCount === visiblePhotoIds.length && visiblePhotoIds.length > 0
                  ? "取消全选"
                  : "全选当前"}
              </button>
              {viewMode === "search" ? (
                <button className="secondary-button" type="button" onClick={resetToLibrary}>
                  <RotateCcw size={16} />
                  返回照片库
                </button>
              ) : null}
            </div>
          </header>

          <section className="filter-bar">
            <div className="filter-header">
              <h3>
                <Filter size={16} />
                高级筛选
              </h3>
              <div className="result-meta">
                {hasActiveFilters ? (
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={clearFilters}
                  >
                    <RotateCcw size={16} />
                    清空筛选
                  </button>
                ) : null}
              </div>
            </div>
            {activeFilterChips.length ? (
              <div className="filter-summary">
                <span className="helper-text">已生效 {activeFilterChips.length} 项条件</span>
                <div className="filter-chip-list">
                  {activeFilterChips.map((chip) => (
                    <button
                      className="filter-chip"
                      key={chip.id}
                      type="button"
                      onClick={() => removeAppliedFilter(chip.id)}
                    >
                      <span>{chip.label}</span>
                      <X size={14} />
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="filter-groups">
              <section className="filter-group">
                <div className="filter-group-header">
                  <h4>标签筛选</h4>
                  <span className="helper-text">标签输入手动应用，模式切换实时生效</span>
                </div>
                <div className="filter-row">
                  <input
                    className="text-input"
                    placeholder="标签，逗号分隔"
                    value={draftFilters.tags}
                    onChange={(event) =>
                      setDraftFilters((current) => ({ ...current, tags: event.target.value }))
                    }
                  />
                  <div className="mode-switch">
                    <button
                      className={draftFilters.tagMode === "any" ? "mode-button active" : "mode-button"}
                      type="button"
                      onClick={() =>
                        updateRealtimeFilters((current) => ({ ...current, tagMode: "any" }))
                      }
                    >
                      任一匹配
                    </button>
                    <button
                      className={draftFilters.tagMode === "all" ? "mode-button active" : "mode-button"}
                      type="button"
                      onClick={() =>
                        updateRealtimeFilters((current) => ({ ...current, tagMode: "all" }))
                      }
                    >
                      全部匹配
                    </button>
                  </div>
                  <button
                    className="secondary-button"
                    disabled={!hasPendingTagChanges}
                    type="button"
                    onClick={applyTagFilters}
                  >
                    应用标签
                  </button>
                </div>
              </section>
            </div>
          </section>

          {selectedPhotoIds.length > 0 ? (
            <section className="batch-bar">
              <span className="pill">
                <Tags size={14} />
                已选 {selectedPhotoIds.length} 张
              </span>
              <input
                className="text-input"
                placeholder="批量标签，逗号分隔"
                value={batchTagsInput}
                onChange={(event) => setBatchTagsInput(event.target.value)}
              />
              <button
                className="secondary-button"
                disabled={isBatchWorking || !splitTags(batchTagsInput).length}
                type="button"
                onClick={() =>
                  void handleBatchAction(
                    { action: "append-tags", tags: splitTags(batchTagsInput) },
                    "已批量追加标签",
                  )
                }
              >
                <Tags size={16} />
                追加标签
              </button>
              <button
                className="secondary-button"
                disabled={isBatchWorking || !splitTags(batchTagsInput).length}
                type="button"
                onClick={() =>
                  void handleBatchAction(
                    { action: "replace-tags", tags: splitTags(batchTagsInput) },
                    "已批量替换标签",
                  )
                }
              >
                <Save size={16} />
                替换标签
              </button>
              <button
                className="secondary-button"
                disabled={isBatchWorking}
                type="button"
                onClick={() =>
                  void handleBatchAction({ action: "auto-tag" }, "已批量生成自动标签")
                }
              >
                <Sparkles size={16} />
                自动标签
              </button>
              <button
                className="danger-button"
                disabled={isBatchWorking}
                type="button"
                onClick={() => {
                  if (window.confirm("确认批量删除已选照片吗？")) {
                    void handleBatchAction({ action: "delete" }, "已批量删除照片");
                  }
                }}
              >
                <Trash2 size={16} />
                批量删除
              </button>
            </section>
          ) : null}

          {isLoadingLibrary ? (
            <div className="empty-state">
              <span className="spinner dark" />
            </div>
          ) : visibleResults.length ? (
            <div className="gallery">
              {visibleResults.map((item) => (
                <article className="photo-card" key={`${item.photo.id}-${item.rank ?? "library"}`}>
                  <button
                    className="check-overlay"
                    type="button"
                    onClick={() => toggleSelectedPhoto(item.photo.id)}
                  >
                    <input checked={selectedPhotoIds.includes(item.photo.id)} readOnly type="checkbox" />
                  </button>
                  <button
                    className="photo-thumb"
                    type="button"
                    onClick={() => void openDetail(item.photo.id)}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img alt={item.photo.filename} src={item.photo.thumbUrl} />
                    {item.rank ? <span className="rank-badge">#{item.rank}</span> : null}
                    {typeof item.score === "number" ? (
                      <span className="score-badge">{Math.round(item.score * 100)}%</span>
                    ) : null}
                  </button>
                  <div className="photo-info">
                    <span className="photo-name" title={item.photo.filename}>
                      {item.photo.title || item.photo.filename}
                    </span>
                    <div className="photo-detail">
                      <span>
                        {item.photo.width} x {item.photo.height}
                      </span>
                      <span>{formatBytes(item.photo.sizeBytes)}</span>
                    </div>
                    {(item.photo.tags.length || item.photo.autoTags.length) ? (
                      <div className="tag-list">
                        {item.photo.tags.map((tag) => (
                          <span className="tag-chip" key={`${item.photo.id}-${tag}`}>
                            {tag}
                          </span>
                        ))}
                        {item.photo.autoTags
                          .filter((tag) => !item.photo.tags.includes(tag))
                          .slice(0, 3)
                          .map((tag) => (
                            <span className="tag-chip muted" key={`${item.photo.id}-auto-${tag}`}>
                              {tag}
                            </span>
                          ))}
                      </div>
                    ) : null}
                    <div className="card-actions">
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => void openDetail(item.photo.id)}
                      >
                        查看详情
                      </button>
                      <button
                        className="danger-button"
                        type="button"
                        onClick={() => void handleDeletePhoto(item.photo.id)}
                      >
                        删除
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <Images size={34} />
              <strong>{viewMode === "search" ? "没有匹配结果" : "照片库为空"}</strong>
              <span>
                {viewMode === "search"
                  ? hasActiveFilters
                    ? "未找到匹配结果，可能被当前筛选条件过滤。"
                    : "换个描述或查询图再试一次。"
                  : "上传照片后即可检索。"}
              </span>
              {viewMode === "search" && hasActiveFilters ? (
                <div className="empty-actions">
                  <button className="secondary-button" type="button" onClick={clearFilters}>
                    <RotateCcw size={16} />
                    清空筛选
                  </button>
                  <button className="secondary-button" type="button" onClick={resetToLibrary}>
                    返回照片库
                  </button>
                </div>
              ) : null}
            </div>
          )}
        </section>
      </div>

      {activePhotoId && detailPhoto ? (
        <div className="modal-backdrop" role="presentation" onClick={closeDetail}>
          <div className="detail-modal" role="dialog" onClick={(event) => event.stopPropagation()}>
            <div className="detail-modal-header">
              <div>
                <h3>{detailPhoto.metadata.title || detailPhoto.filename}</h3>
                <p>{detailPhoto.filename}</p>
              </div>
              <button className="icon-button" type="button" onClick={closeDetail}>
                <X size={16} />
              </button>
            </div>
            <div className="detail-modal-body">
              <div className="detail-preview">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img alt={detailPhoto.filename} src={detailPhoto.imageUrl} />
              </div>
              <div className="detail-form">
                <label className="field">
                  <span>标题</span>
                  <input
                    className="text-input"
                    value={detailPhoto.metadata.title}
                    onChange={(event) =>
                      setDetailPhoto((current) =>
                        current
                          ? {
                              ...current,
                              metadata: { ...current.metadata, title: event.target.value },
                              title: event.target.value,
                            }
                          : current,
                      )
                    }
                  />
                </label>
                <label className="field">
                  <span>描述</span>
                  <textarea
                    className="text-area"
                    value={detailPhoto.metadata.description}
                    onChange={(event) =>
                      setDetailPhoto((current) =>
                        current
                          ? {
                              ...current,
                              metadata: { ...current.metadata, description: event.target.value },
                              description: event.target.value,
                            }
                          : current,
                      )
                    }
                  />
                </label>
                <label className="field">
                  <span>标签</span>
                  <input
                    className="text-input"
                    placeholder="逗号分隔"
                    value={detailTagsInput}
                    onChange={(event) => setDetailTagsInput(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>拍摄时间</span>
                  <input
                    className="text-input"
                    type="datetime-local"
                    value={toDateTimeLocal(detailPhoto.metadata.capturedAt)}
                    onChange={(event) =>
                      setDetailPhoto((current) =>
                        current
                          ? {
                              ...current,
                              metadata: {
                                ...current.metadata,
                                capturedAt: event.target.value ? new Date(event.target.value).toISOString() : null,
                              },
                              capturedAt: event.target.value ? new Date(event.target.value).toISOString() : null,
                            }
                          : current,
                      )
                    }
                  />
                </label>
                <label className="field">
                  <span>地点</span>
                  <input
                    className="text-input"
                    value={detailPhoto.metadata.location}
                    onChange={(event) =>
                      setDetailPhoto((current) =>
                        current
                          ? {
                              ...current,
                              metadata: { ...current.metadata, location: event.target.value },
                              location: event.target.value,
                            }
                          : current,
                      )
                    }
                  />
                </label>

                <div className="meta-panel">
                  <strong>自动标签</strong>
                  <div className="tag-list">
                    {detailPhoto.metadata.autoTags.length ? (
                      detailPhoto.metadata.autoTags.map((tag) => (
                        <span className="tag-chip muted" key={`${detailPhoto.id}-modal-${tag}`}>
                          {tag}
                        </span>
                      ))
                    ) : (
                      <span className="helper-text">暂未生成自动标签</span>
                    )}
                  </div>
                </div>

                <div className="meta-panel">
                  <strong>基础信息</strong>
                  <span className="helper-text">
                    {detailPhoto.width} x {detailPhoto.height} · {formatBytes(detailPhoto.sizeBytes)}
                  </span>
                  <span className="helper-text">上传时间：{formatDateTime(detailPhoto.createdAt)}</span>
                </div>
              </div>
            </div>
            <div className="detail-modal-actions">
              <button
                className="secondary-button"
                type="button"
                onClick={() => void handleGenerateTags(detailPhoto.id)}
              >
                <Sparkles size={16} />
                生成自动标签
              </button>
              <a className="secondary-button detail-link" href={`/photos/${detailPhoto.id}`}>
                <ExternalLink size={16} />
                独立详情页
              </a>
              <button
                className="secondary-button"
                disabled={isSavingDetail}
                type="button"
                onClick={() => void handleSaveDetail()}
              >
                {isSavingDetail ? <Loader2 size={16} /> : <Save size={16} />}
                保存
              </button>
              <button
                className="danger-button"
                type="button"
                onClick={() => void handleDeletePhoto(detailPhoto.id)}
              >
                <Trash2 size={16} />
                删除
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const data = await response.json().catch(() => undefined);

  if (!response.ok) {
    const message =
      data && typeof data.error === "string" ? data.error : `请求失败：${response.status}`;
    throw new Error(message);
  }

  return data as T;
}

function messageFromError(error: unknown): string {
  return error instanceof Error ? error.message : "操作失败。";
}

function splitTags(value: string): string[] {
  return Array.from(
    new Set(
      value
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  );
}

function formatFileSelection(files: File[]): string {
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  return `${files.length} 张，${formatBytes(totalBytes)}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function toPhotoFilterInput(filters: FilterFormState): PhotoFilterInput {
  return {
    tags: splitTags(filters.tags),
    tagMode: filters.tagMode,
  };
}

function buildPhotoQuery(filters: FilterFormState): string {
  const filterInput = toPhotoFilterInput(filters);
  const params = new URLSearchParams();

  if (filterInput.tags?.length) {
    params.set("tags", filterInput.tags.join(","));
  }
  if (filterInput.tagMode && filterInput.tagMode !== "any") {
    params.set("tagMode", filterInput.tagMode);
  }

  const query = params.toString();
  return query ? `?${query}` : "";
}

function appendFilterFormData(formData: FormData, filters: FilterFormState) {
  const input = toPhotoFilterInput(filters);

  if (input.tags?.length) {
    formData.append("tags", input.tags.join(","));
  }
  if (input.tagMode) {
    formData.append("tagMode", input.tagMode);
  }
}

function toDateTimeLocal(value: string | null): string {
  if (!value) {
    return "";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60 * 1000);
  return local.toISOString().slice(0, 16);
}

function formatDateTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("zh-CN");
}

function normalizeTagString(value: string) {
  return splitTags(value).join(", ");
}

function parseFiltersFromSearchParams(
  searchParams: URLSearchParams | ReturnType<typeof useSearchParams>,
): FilterFormState {
  return {
    tags: splitTags(searchParams.get("tags") ?? "").join(", "),
    tagMode: searchParams.get("tagMode") === "all" ? "all" : "any",
  };
}

function buildFilterChips(filters: FilterFormState) {
  const chips: Array<{ id: string; label: string }> = [];
  const normalizedTags = splitTags(filters.tags);

  if (normalizedTags.length) {
    chips.push({ id: "tags", label: `标签：${normalizedTags.join(" / ")}` });
    if (filters.tagMode === "all") {
      chips.push({ id: "tagMode", label: "标签模式：全部匹配" });
    }
  }

  return chips;
}
