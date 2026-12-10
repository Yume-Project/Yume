import type {
  BulkJlptInput,
  ReadingInput,
  ReadingQualityFilter,
} from "@app/shared";

export interface ReadingPassage {
  id: number;
  title: string;
  jlpt: number | null;
}

export interface ReadingListResponse {
  total: number;
  page: number;
  pageSize: number;
  passages: (ReadingPassage & {
    excerpt?: string;
    qualityIssueCount?: number;
  })[];
}

export interface ReadingPassageDetail extends ReadingPassage {
  content: string;
  translation: string | null;
}

export interface ReadingDetailResponse {
  passage: ReadingPassageDetail;
}

interface ReadingEditResponse {
  passage: ReadingInput & { id: number };
}

export interface ReadingQuestion {
  id: number;
  question: string;
  options: string[];
  position: number;
}

export interface ReadingQuestionsResponse {
  success: boolean;
  questions: ReadingQuestion[];
}

export interface ReadingAnswer {
  questionId: number;
  selectedOption: number;
}

export interface ReadingResult {
  id: number;
  userId: number;
  passageId: number;
  score: number;
  correctCount: number;
  totalCount: number;
  timeSpent: number;
}

export interface ReadingResultDetail {
  id: number;
  questionId: number;
  selectedOption: number;
  isCorrect: boolean;
  question: {
    id: number;
    question: string;
    options: string[];
    correctIndex: number;
    position: number;
  };
}

export interface ReadingResultDetailResponse {
  success: boolean;
  data: ReadingResult & {
    createdAt: string;
    passage: {
      id: number;
      title: string;
      jlpt: number | null;
    };
    details: ReadingResultDetail[];
  };
}

export interface ReadingSubmitResponse {
  success: boolean;
  data: {
    result: ReadingResult;
    details: ReadingResultDetail[];
  };
}

/**
 * Đọc thông báo lỗi trả về từ API.
 */
async function getApiErrorMessage(
  response: Response,
  fallback: string,
): Promise<string> {
  try {
    const data = await response.json();
    return data?.message || data?.error?.message || fallback;
  } catch {
    return fallback;
  }
}

/**
 * Lấy danh sách bài đọc.
 * GET /api/reading?includeExcerpt=true
 */
export function fetchReadingList(
  page = 1,
  jlpt: number | null = null,
): Promise<ReadingListResponse> {
  const params = new URLSearchParams({
    includeExcerpt: "true",
    page: String(page),
  });
  if (jlpt !== null) params.set("jlpt", String(jlpt));
  return requestReadingCatalog(
    `/api/reading?${params}`,
    "Không thể tải danh sách bài đọc.",
  );
}

export interface ReadingAdminListResponse extends ReadingListResponse {
  total: number;
  page: number;
  pageSize: number;
}

export function fetchAdminReadingList(
  page: number,
  jlpt: number | null,
  quality?: ReadingQualityFilter,
): Promise<ReadingAdminListResponse> {
  const params = new URLSearchParams({ page: String(page) });
  if (jlpt !== null) params.set("jlpt", String(jlpt));
  if (quality) params.set("quality", quality);
  return requestReadingCatalog(
    `/api/reading/admin-list?${params}`,
    "Không thể tải danh sách bài đọc.",
  );
}

export function bulkUpdateReadingJlpt(
  input: BulkJlptInput,
): Promise<{ matchedCount: number }> {
  return requestReadingCatalog(
    "/api/reading/bulk-jlpt",
    "Không thể cập nhật cấp độ JLPT.",
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
  );
}

async function requestReadingCatalog<T>(
  url: string,
  fallback: string,
  init?: RequestInit,
): Promise<T> {
  let response: Response;

  try {
    response = await fetch(url, {
      ...init,
      credentials: "include",
    });
  } catch {
    throw new Error("Không thể kết nối đến máy chủ.");
  }

  if (!response.ok) {
    throw new Error(await getApiErrorMessage(response, fallback));
  }

  return (await response.json()) as T;
}

/**
 * Lấy chi tiết bài đọc.
 * GET /api/reading/:id
 */
export async function fetchReadingDetail(
  id: number,
): Promise<ReadingDetailResponse> {
  let response: Response;

  try {
    response = await fetch(`/api/reading/${id}`, {
      method: "GET",
      credentials: "include",
    });
  } catch {
    throw new Error("Không thể kết nối đến máy chủ.");
  }

  if (!response.ok) {
    throw new Error(
      await getApiErrorMessage(
        response,
        response.status === 404
          ? "Không tìm thấy bài đọc."
          : "Không thể tải nội dung bài đọc.",
      ),
    );
  }

  return (await response.json()) as ReadingDetailResponse;
}

/**
 * Lấy danh sách câu hỏi của bài đọc.
 * GET /api/reading/:id/questions
 */
export async function fetchReadingQuestions(
  passageId: number,
): Promise<ReadingQuestionsResponse> {
  let response: Response;

  try {
    response = await fetch(`/api/reading/${passageId}/questions`, {
      method: "GET",
      credentials: "include",
    });
  } catch {
    throw new Error("Không thể kết nối đến máy chủ.");
  }

  if (!response.ok) {
    throw new Error(
      await getApiErrorMessage(response, "Không thể tải câu hỏi đọc hiểu."),
    );
  }

  return (await response.json()) as ReadingQuestionsResponse;
}

/**
 * Nộp bài đọc hiểu.
 * POST /api/reading/submit
 */
export async function submitReadingQuiz(
  passageId: number,
  timeSpent: number,
  answers: ReadingAnswer[],
): Promise<ReadingSubmitResponse> {
  let response: Response;

  try {
    response = await fetch("/api/reading/submit", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        passageId,
        timeSpent,
        answers,
      }),
    });
  } catch {
    throw new Error("Không thể kết nối đến máy chủ.");
  }

  if (!response.ok) {
    throw new Error(
      await getApiErrorMessage(
        response,
        response.status === 401
          ? "Vui lòng đăng nhập để nộp bài."
          : "Không thể nộp bài. Vui lòng thử lại.",
      ),
    );
  }

  return (await response.json()) as ReadingSubmitResponse;
}

/**
 * Lấy chi tiết kết quả bài đọc.
 * GET /api/reading/results/:resultId
 */
export async function fetchReadingResult(
  resultId: number,
): Promise<ReadingResultDetailResponse> {
  let response: Response;

  try {
    response = await fetch(`/api/reading/results/${resultId}`, {
      method: "GET",
      credentials: "include",
    });
  } catch {
    throw new Error("Không thể kết nối đến máy chủ.");
  }

  if (!response.ok) {
    throw new Error(
      await getApiErrorMessage(
        response,
        response.status === 404
          ? "Không tìm thấy kết quả bài đọc."
          : "Không thể tải kết quả bài đọc.",
      ),
    );
  }

  return (await response.json()) as ReadingResultDetailResponse;
}

// ADMIN (Từ nhánh main)

export async function createReading(data: ReadingInput): Promise<void> {
  const res = await fetch("/api/reading", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.error?.message || "Thêm bài đọc thất bại.");
  }
}

export async function fetchReadingForEdit(
  id: number,
): Promise<ReadingEditResponse> {
  const response = await fetch(`/api/reading/${id}/edit`, {
    credentials: "include",
  });
  if (!response.ok) {
    throw new Error(
      await getApiErrorMessage(response, "Không thể tải dữ liệu bài đọc."),
    );
  }
  return (await response.json()) as ReadingEditResponse;
}

export async function updateReading(
  id: number,
  data: ReadingInput,
  preserveQuestions = false,
): Promise<void> {
  const query = preserveQuestions ? "?preserveQuestions=true" : "";
  const res = await fetch(`/api/reading/${id}${query}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.error?.message || "Cập nhật bài đọc thất bại.");
  }
}

export async function deleteReading(id: number): Promise<void> {
  const res = await fetch(`/api/reading/${id}`, { method: "DELETE" });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.error?.message || "Xóa bài đọc thất bại.");
  }
}

async function readingDeletionRequest<T>(
  path: string,
  input: object,
): Promise<T> {
  const response = await fetch(`/api/reading/bulk-delete/${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!response.ok)
    throw new Error(
      await getApiErrorMessage(
        response,
        "Không thể thực hiện thao tác xóa bài đọc.",
      ),
    );
  return (await response.json()) as T;
}
export function previewReadingDeletion(ids: number[]) {
  return readingDeletionRequest<import("@app/shared").ReadingBulkDeletePreview>(
    "preview",
    { ids },
  );
}
export function applyReadingDeletion(ids: number[], token: string) {
  return readingDeletionRequest<{ deletedCount: number }>("apply", {
    ids,
    token,
  });
}
