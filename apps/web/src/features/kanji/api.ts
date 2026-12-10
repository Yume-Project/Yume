import type {
  ErrorResponse,
  KanjiAdminListResponse,
  KanjiBulkMetadataInput,
  KanjiDetailPageResponse,
  KanjiInput,
  KanjiListResponse,
  KanjiQualityFilter,
  KanjiResponse,
} from "@app/shared";

export const CONNECTION_ERROR = "Lỗi kết nối!";
export { BULK_JLPT_LIMIT as KANJI_PAGE_SIZE } from "@app/shared";
export const KANJI_NOT_FOUND = "Không tìm thấy chữ Kanji này!";

async function requestJson<T>(
  url: string,
  init: RequestInit,
  fallbackMessage: string,
): Promise<T> {
  let response: Response;

  try {
    response = await fetch(url, { ...init, credentials: "include" });
  } catch {
    // fetch only rejects when the server cannot be reached.
    throw new Error(CONNECTION_ERROR);
  }

  // The API answers 500 when it cannot reach the database.
  if (response.status >= 500) {
    throw new Error(CONNECTION_ERROR);
  }

  if (response.status === 401) {
    throw new Error("Vui lòng đăng nhập để tiếp tục.");
  }

  if (response.status === 403) {
    throw new Error("Bạn không có quyền thực hiện thao tác này.");
  }

  if (!response.ok) {
    const data = (await response
      .json()
      .catch(() => null)) as ErrorResponse | null;
    throw new Error(data?.error?.message ?? fallbackMessage);
  }

  // 204 No Content (e.g. DELETE) has no body to parse.
  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export function fetchKanjiList(
  page: number,
  pageSize: number,
  keyword = "",
  jlpt?: number,
): Promise<KanjiListResponse> {
  return fetchCatalogPage("/api/kanji", page, pageSize, keyword, jlpt);
}

export function fetchAdminKanjiList(
  page: number,
  pageSize: number,
  keyword: string,
  jlpt?: number,
  quality?: KanjiQualityFilter,
): Promise<KanjiAdminListResponse> {
  return fetchCatalogPage(
    "/api/kanji/admin-list",
    page,
    pageSize,
    keyword,
    jlpt,
    quality,
  );
}

function fetchCatalogPage<T extends KanjiListResponse>(
  path: string,
  page: number,
  pageSize: number,
  keyword: string,
  jlpt?: number,
  quality?: KanjiQualityFilter,
): Promise<T> {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  });

  if (keyword.trim()) {
    params.set("keyword", keyword.trim());
  }
  if (jlpt !== undefined) {
    params.set("jlpt", String(jlpt));
  }

  if (quality) params.set("quality", quality);

  return requestJson(
    `${path}?${params}`,
    { method: "GET" },
    "Không thể tải danh sách Kanji.",
  );
}

export function createKanji(input: KanjiInput): Promise<KanjiResponse> {
  return requestJson<KanjiResponse>(
    "/api/kanji",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    "Không thể thêm chữ Kanji.",
  );
}

export function fetchKanji(id: number): Promise<KanjiResponse> {
  return requestJson<KanjiResponse>(
    `/api/kanji/${id}`,
    { method: "GET" },
    "Không thể tải chữ Kanji.",
  );
}

export function fetchKanjiDetail(
  id: number,
  page = 1,
): Promise<KanjiDetailPageResponse> {
  return requestJson<KanjiDetailPageResponse>(
    `/api/kanji/${id}?page=${page}`,
    { method: "GET" },
    "Không thể tải chi tiết Kanji.",
  );
}

export function updateKanji(
  id: number,
  input: KanjiInput,
): Promise<KanjiResponse> {
  return requestJson<KanjiResponse>(
    `/api/kanji/${id}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    "Không thể cập nhật chữ Kanji.",
  );
}

export function deleteKanji(id: number): Promise<void> {
  return requestJson<void>(
    `/api/kanji/${id}`,
    { method: "DELETE" },
    "Không thể xóa chữ Kanji.",
  );
}

export function bulkUpdateKanjiMetadata(input: KanjiBulkMetadataInput) {
  return requestJson<{ matchedCount: number }>(
    "/api/kanji/bulk-metadata",
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    "Không thể cập nhật phân loại Kanji.",
  );
}

export function previewKanjiDeletion(ids: number[]) {
  return requestJson<import("@app/shared").KanjiBulkDeletePreview>(
    "/api/kanji/bulk-delete/preview",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    },
    "Không thể xem trước thao tác xóa.",
  );
}
export function applyKanjiDeletion(ids: number[], token: string) {
  return requestJson<{ deletedCount: number }>(
    "/api/kanji/bulk-delete/apply",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids, token }),
    },
    "Không thể xóa Kanji. Vui lòng xem trước lại.",
  );
}
