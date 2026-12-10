import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchFlashcardDeckForLearning } from "../../web/src/features/flashcards/api.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchFlashcardDeckForLearning", () => {
  it("calls the personal learning endpoint with cookie credentials", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        deck: { id: 7, cards: [] },
        total: 0,
        page: 1,
        pageSize: 50,
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchFlashcardDeckForLearning(7)).resolves.toEqual({
      deck: { id: 7, cards: [] },
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/flashcards/decks/7/learning?page=1",
      expect.objectContaining({ method: "GET", credentials: "include" }),
    );
  });

  it("loads every page before returning a complete learning deck", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          deck: { id: 7, cards: [{ id: 1 }] },
          total: 2,
          page: 1,
          pageSize: 1,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          deck: { id: 7, cards: [{ id: 2 }] },
          total: 2,
          page: 2,
          pageSize: 1,
        }),
      });
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchFlashcardDeckForLearning(7)).resolves.toEqual({
      deck: { id: 7, cards: [{ id: 1 }, { id: 2 }] },
    });
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      "/api/flashcards/decks/7/learning?page=1",
      "/api/flashcards/decks/7/learning?page=2",
    ]);
  });

  it.each(["changed count", "duplicate cards", "missing cards"])(
    "rejects %s instead of starting a partial session",
    async (mode) => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            deck: { id: 7, cards: [{ id: 1 }] },
            total: 2,
            page: 1,
            pageSize: 1,
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            deck: {
              id: 7,
              cards:
                mode === "missing cards"
                  ? []
                  : [{ id: mode === "duplicate cards" ? 1 : 2 }],
            },
            total: mode === "changed count" ? 3 : 2,
            page: 2,
            pageSize: 1,
          }),
        });
      vi.stubGlobal("fetch", fetchMock);
      await expect(fetchFlashcardDeckForLearning(7)).rejects.toThrow(
        "Bộ thẻ đã thay đổi",
      );
    },
  );

  it("shows the specified connection error when the request cannot connect", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    await expect(fetchFlashcardDeckForLearning(7)).rejects.toThrow(
      "Lỗi kết nối!",
    );
  });

  it("uses the localized fallback when the learning endpoint returns no message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({}),
      }),
    );

    await expect(fetchFlashcardDeckForLearning(7)).rejects.toThrow(
      "Không thể tải bộ flashcard.",
    );
  });
});
