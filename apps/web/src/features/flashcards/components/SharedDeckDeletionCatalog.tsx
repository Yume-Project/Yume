import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import type {
  FlashcardDeckListItem,
  FlashcardQualityFilter,
} from "@app/shared";
import { fetchSharedDeckDeletionCatalog } from "../api";
import SharedDeckBulkDelete from "./SharedDeckBulkDelete";

export default function SharedDeckDeletionCatalog({
  keyword,
  quality,
  decks,
}: {
  keyword: string;
  quality?: FlashcardQualityFilter;
  decks: FlashcardDeckListItem[];
}) {
  const [page, setPage] = useState(1);
  const [ids, setIds] = useState<number[]>([]);
  const [success, setSuccess] = useState("");
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["sharedDeckDeletionCatalog", keyword, quality, page],
    queryFn: () => fetchSharedDeckDeletionCatalog(keyword, page, quality),
    retry: false,
  });
  const totalPages = Math.max(1, Math.ceil((query.data?.total ?? 0) / 20));
  if (query.data && page > totalPages) {
    setPage(totalPages);
    setIds([]);
  }
  const rows = query.data?.decks ?? [];
  const eligibleIds = new Set(rows.map((row) => row.id));
  const search = keyword.toLocaleLowerCase("vi-VN");
  const displayRows = quality
    ? decks
    : decks.filter(
        (deck) =>
          deck.visibility === "SHARED" &&
          (deck.name.toLocaleLowerCase("vi-VN").includes(search) ||
            deck.description?.toLocaleLowerCase("vi-VN").includes(search)),
      );
  return (
    <section className="flashcard-deck-section" aria-label="Bộ dùng chung">
      <header className="flashcard-deck-section-heading">
        <div>
          <h2>Bộ dùng chung</h2>
          <p>Các bộ flashcard được tạo sẵn cho mọi người học.</p>
        </div>
      </header>
      {success && (
        <p className="flashcard-note" role="status">
          {success}
        </p>
      )}
      {query.isPending ? (
        <p className="flashcard-note" role="status">
          Đang tải danh sách bộ flashcard...
        </p>
      ) : query.isError ? (
        <div className="flashcard-error" role="alert">
          <p>{query.error.message}</p>
          <button type="button" onClick={() => void query.refetch()}>
            Thử tải lại
          </button>
        </div>
      ) : (
        <>
          <div className="flashcard-selection-toolbar">
            <label className="flashcard-select-page">
              <input
                type="checkbox"
                disabled={rows.length === 0}
                checked={
                  rows.length > 0 && rows.every((row) => ids.includes(row.id))
                }
                onChange={(event) =>
                  setIds(event.target.checked ? rows.map((row) => row.id) : [])
                }
              />
              Chọn trang này
            </label>
            <span>{ids.length ? `Đã chọn ${ids.length} bộ` : ""}</span>
            {ids.length > 0 && (
              <SharedDeckBulkDelete
                key={ids.join(":") + page}
                ids={ids}
                onDeleted={(count) => {
                  setIds([]);
                  setSuccess(`Đã xóa ${count} bộ dùng chung.`);
                  for (const queryKey of [
                    ["sharedDeckDeletionCatalog"],
                    ["flashcardDecks"],
                    ["flashcardDeckQuality"],
                  ])
                    void client.invalidateQueries({ queryKey });
                }}
              />
            )}
          </div>
          <ul className="flashcard-deck-list">
            {displayRows.map((row) => (
              <li key={row.id} className="flashcard-deck-list-item">
                {eligibleIds.has(row.id) && (
                  <label className="flashcard-deck-select">
                    <input
                      type="checkbox"
                      aria-label={`Chọn bộ ${row.name}`}
                      checked={ids.includes(row.id)}
                      disabled={!ids.includes(row.id) && ids.length >= 20}
                      onChange={(event) =>
                        setIds(
                          event.target.checked
                            ? [...ids, row.id]
                            : ids.filter((id) => id !== row.id),
                        )
                      }
                    />
                    Chọn để xóa
                  </label>
                )}
                <h3>{row.name}</h3>
                {row.description && (
                  <p className="flashcard-deck-description">
                    {row.description}
                  </p>
                )}
                <p className="flashcard-deck-count">
                  <span
                    className="flashcard-deck-count-icon"
                    aria-hidden="true"
                  />
                  {row.cardCount} thẻ
                </p>
                <div className="flashcard-deck-actions">
                  <Link to={`/flashcards/${row.id}`}>Xem bộ thẻ</Link>
                </div>
              </li>
            ))}
          </ul>
          {displayRows.length === 0 && (
            <p className="flashcard-note" role="status">
              Không tìm thấy bộ dùng chung phù hợp.
            </p>
          )}
          {totalPages > 1 && (
            <nav
              className="flashcard-pagination"
              aria-label="Phân trang bộ dùng chung"
            >
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => {
                  setIds([]);
                  setPage(page - 1);
                }}
              >
                Trang trước
              </button>
              <span className="flashcard-pagination-status">
                Trang {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => {
                  setIds([]);
                  setPage(page + 1);
                }}
              >
                Trang sau
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
