import type {
  BulkJlptInput,
  WordQualityFilter,
  ErrorResponse,
  WordDetailResponse,
  WordEditResponse,
  WordListResponse,
  CreateWordInput,
} from "@app/shared";

export { BULK_JLPT_LIMIT as WORDS_PAGE_SIZE } from "@app/shared";
export const CONNECTION_ERROR = "Lỗi kết nối!";

async function requestJson<T>(
  url: string,
  fallbackMessage: string,
  init?: RequestInit,
): Promise<T> {
  let response: Response;

  try {
    response = await fetch(url, {
      ...init,
      credentials: "include",
    });
  } catch {
    throw new Error(CONNECTION_ERROR);
  }

  if (response.status >= 500) {
    throw new Error(CONNECTION_ERROR);
  }

  if (response.status === 401) {
    throw new Error("Vui lòng đăng nhập để tiếp tục.");
  }

  if (!response.ok) {
    const data = (await response
      .json()
      .catch(() => null)) as ErrorResponse | null;
    throw new Error(data?.error?.message ?? fallbackMessage);
  }

  return (await response.json()) as T;
}

export function fetchWordList(
  q: string,
  page: number,
  pageSize: number,
): Promise<WordListResponse> {
  const params = new URLSearchParams({
    q,
    page: String(page),
    pageSize: String(pageSize),
  });

  return requestJson<WordListResponse>(
    `/api/words?${params}`,
    "Không thể tải danh sách từ vựng.",
  );
}

export function fetchWordQualityList(
  q: string,
  page: number,
  quality: WordQualityFilter,
) {
  const params = new URLSearchParams({ q, page: String(page), quality });
  return requestJson<WordListResponse>(
    `/api/words/quality?${params}`,
    "Không thể tải kết quả chất lượng từ vựng.",
  );
}

export function fetchWord(id: number): Promise<WordDetailResponse> {
  return requestJson<WordDetailResponse>(
    `/api/words/${id}`,
    "Không thể tải thông tin từ vựng.",
  );
}
export async function createWord(data: CreateWordInput): Promise<void> {
  const response = await fetch("/api/words", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => null);
    throw new Error(errorData?.error?.message || "Thêm từ vựng thất bại.");
  }
}
export async function updateWord(
  id: number,
  data: CreateWordInput,
): Promise<void> {
  const response = await fetch(`/api/words/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => null);
    throw new Error(errorData?.error?.message || "Cập nhật từ vựng thất bại.");
  }
}

export async function deleteWord(id: number): Promise<void> {
  const response = await fetch(`/api/words/${id}`, {
    method: "DELETE",
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => null);
    throw new Error(errorData?.error?.message || "Xóa từ vựng thất bại.");
  }
}

export function bulkUpdateWordJlpt(input: BulkJlptInput) {
  return requestJson<{ matchedCount: number }>(
    "/api/words/bulk-jlpt",
    "Không thể cập nhật cấp độ JLPT.",
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
  );
}

export function previewWordDeletion(ids: number[]) {
  return requestJson<import("@app/shared").WordBulkDeletePreview>(
    "/api/words/bulk-delete/preview",
    "Không thể xem trước thao tác xóa.",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    },
  );
}
export function applyWordDeletion(ids: number[], token: string) {
  return requestJson<{ deletedCount: number }>(
    "/api/words/bulk-delete/apply",
    "Không thể xóa từ vựng.",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids, token }),
    },
  );
}

export function fetchWordForEdit(id: number): Promise<WordEditResponse> {
  return requestJson<WordEditResponse>(
    `/api/words/${id}/edit`,
    "Không thể tải dữ liệu chỉnh sửa.",
  );
}
