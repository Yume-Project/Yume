import type {
  ErrorResponse,
  FlashcardCardCreateInput,
  FlashcardCardUpdateInput,
  FlashcardDeckCreateInput,
  FlashcardDeckDetailResponse,
  FlashcardDeckListResponse,
  FlashcardDeckListPageResponse,
  FlashcardDeckPageResponse,
  FlashcardItem,
  FlashcardQualityFilter,
  FlashcardQualityListResponse,
} from "@app/shared";

export const CONNECTION_ERROR = "Lỗi kết nối!";

export async function fetchFlashcardDecks(
  page = 1,
  keyword = "",
  visibility?: "SHARED" | "PERSONAL",
): Promise<FlashcardDeckListPageResponse> {
  const params = new URLSearchParams({ page: String(page), keyword });
  if (visibility) params.set("visibility", visibility);
  let response: Response;

  try {
    response = await fetch(`/api/flashcards/decks?${params}`, {
      credentials: "include",
    });
  } catch {
    throw new Error(CONNECTION_ERROR);
  }

  if (response.status >= 500) {
    throw new Error(CONNECTION_ERROR);
  }

  if (response.status === 401) {
    throw new Error("Vui lòng đăng nhập để xem bộ flashcard.");
  }

  if (!response.ok) {
    const data = (await response
      .json()
      .catch(() => null)) as ErrorResponse | null;
    throw new Error(
      data?.error?.message ?? "Không thể tải danh sách bộ flashcard.",
    );
  }

  return (await response.json()) as FlashcardDeckListPageResponse;
}

async function flashcardRequest<T>(
  url: string,
  init: RequestInit,
  fallbackMessage: string,
): Promise<T> {
  let response: Response;
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");

  try {
    response = await fetch(url, {
      ...init,
      credentials: "include",
      headers,
    });
  } catch {
    throw new Error(CONNECTION_ERROR);
  }

  const data = (await response.json().catch(() => null)) as
    | T
    | ErrorResponse
    | null;
  if (!response.ok) {
    const error =
      data !== null && typeof data === "object" && "error" in data
        ? data.error
        : null;
    if (response.status >= 500 || error?.code === "DATABASE_UNAVAILABLE") {
      throw new Error(CONNECTION_ERROR);
    }
    if (error?.code === "UNAUTHORIZED") {
      throw new Error("Vui lòng đăng nhập để tiếp tục.");
    }
    if (error?.code === "FORBIDDEN") {
      throw new Error("Bạn không có quyền thực hiện thao tác này.");
    }
    throw new Error(error?.message ?? fallbackMessage);
  }

  return data as T;
}

export function fetchSharedDeckQuality(
  quality: FlashcardQualityFilter,
  keyword: string,
  page: number,
) {
  const params = new URLSearchParams({ quality, keyword, page: String(page) });
  return flashcardRequest<FlashcardQualityListResponse>(
    `/api/flashcards/decks/quality?${params}`,
    { method: "GET" },
    "Không thể tải kết quả chất lượng bộ flashcard.",
  );
}

export function fetchFlashcardDeck(
  deckId: number,
  page = 1,
): Promise<FlashcardDeckPageResponse> {
  return flashcardRequest(
    `/api/flashcards/decks/${deckId}?page=${page}`,
    { method: "GET" },
    "Không thể tải bộ flashcard.",
  );
}

export async function fetchFlashcardDeckForLearning(
  deckId: number,
  signal?: AbortSignal,
): Promise<FlashcardDeckDetailResponse> {
  const load = (page: number) =>
    flashcardRequest<FlashcardDeckPageResponse>(
      `/api/flashcards/decks/${deckId}/learning?page=${page}`,
      { method: "GET", signal },
      "Không thể tải bộ flashcard.",
    );
  const first = await load(1);
  const cards = [...first.deck.cards];
  const pages = Math.ceil(first.total / first.pageSize);
  for (let page = 2; page <= pages; page++) {
    const next = await load(page);
    if (next.total !== first.total || next.pageSize !== first.pageSize) {
      throw new Error("Bộ thẻ đã thay đổi. Vui lòng tải lại để học đầy đủ.");
    }
    cards.push(...next.deck.cards);
  }
  if (
    cards.length !== first.total ||
    new Set(cards.map((card) => card.id)).size !== cards.length
  ) {
    throw new Error("Bộ thẻ đã thay đổi. Vui lòng tải lại để học đầy đủ.");
  }
  return { deck: { ...first.deck, cards } };
}

export function createFlashcardDeck(
  input: FlashcardDeckCreateInput,
): Promise<{ deck: FlashcardDeckListResponse["decks"][number] }> {
  return flashcardRequest(
    "/api/flashcards/decks",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
    "Không thể tạo bộ flashcard.",
  );
}

export function createFlashcard(
  deckId: number,
  input: FlashcardCardCreateInput,
): Promise<{ card: FlashcardItem }> {
  return flashcardRequest(
    `/api/flashcards/decks/${deckId}/cards`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
    "Không thể thêm flashcard.",
  );
}

export function updateFlashcard(
  deckId: number,
  cardId: number,
  input: FlashcardCardUpdateInput,
): Promise<{ card: FlashcardItem }> {
  return flashcardRequest(
    `/api/flashcards/decks/${deckId}/cards/${cardId}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
    "Không thể cập nhật flashcard.",
  );
}

export async function deleteFlashcard(
  deckId: number,
  cardId: number,
): Promise<void> {
  await flashcardRequest<null>(
    `/api/flashcards/decks/${deckId}/cards/${cardId}`,
    { method: "DELETE" },
    "Không thể xóa flashcard.",
  );
}

export function fetchSharedDeckDeletionCatalog(
  keyword: string,
  page: number,
  quality?: FlashcardQualityFilter,
) {
  const params = new URLSearchParams({ keyword, page: String(page) });
  if (quality) params.set("quality", quality);
  return flashcardRequest<FlashcardQualityListResponse>(
    `/api/flashcards/decks/bulk-delete/catalog?${params}`,
    { method: "GET" },
    "Không thể tải bộ dùng chung.",
  );
}
export function previewSharedDeckDeletion(ids: number[]) {
  return flashcardRequest<import("@app/shared").SharedDeckDeletePreview>(
    "/api/flashcards/decks/bulk-delete/preview",
    { method: "POST", body: JSON.stringify({ ids }) },
    "Không thể xem trước thao tác xóa.",
  );
}
export function applySharedDeckDeletion(ids: number[], token: string) {
  return flashcardRequest<{ deletedCount: number }>(
    "/api/flashcards/decks/bulk-delete/apply",
    { method: "POST", body: JSON.stringify({ ids, token }) },
    "Không thể xóa bộ dùng chung.",
  );
}
