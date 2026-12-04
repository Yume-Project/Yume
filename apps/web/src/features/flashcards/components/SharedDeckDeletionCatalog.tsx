import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { FlashcardQualityFilter } from "@app/shared";
import { fetchSharedDeckDeletionCatalog } from "../api";
import SharedDeckBulkDelete from "./SharedDeckBulkDelete";

export default function SharedDeckDeletionCatalog({
  keyword,
  quality,
}: {
  keyword: string;
  quality?: FlashcardQualityFilter;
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
  return (
    <section aria-label="Quản lý xóa bộ dùng chung">
      <h2>Xóa bộ dùng chung</h2>
      <p>
        Chọn tối đa 20 bộ trên trang này. Chỉ các bộ dùng chung không có chủ sở
        hữu được liệt kê.
      </p>
      {success && <p role="status">{success}</p>}
      {query.isPending ? (
        <p role="status">Đang tải...</p>
      ) : query.isError ? (
        <div role="alert">
          {query.error.message}
          <button type="button" onClick={() => void query.refetch()}>
            Thử tải lại
          </button>
        </div>
      ) : (
        <>
          <label>
            <input
              type="checkbox"
              disabled={rows.length === 0}
              checked={rows.length > 0 && ids.length === rows.length}
              onChange={(event) =>
                setIds(event.target.checked ? rows.map((row) => row.id) : [])
              }
            />
            Chọn trang hiện tại
          </label>
          <ul>
            {rows.map((row) => (
              <li key={row.id}>
                <label>
                  <input
                    type="checkbox"
                    aria-label={`Chọn bộ ${row.name}`}
                    checked={ids.includes(row.id)}
                    onChange={(event) =>
                      setIds(
                        event.target.checked
                          ? [...ids, row.id]
                          : ids.filter((id) => id !== row.id),
                      )
                    }
                  />
                  {row.name} — {row.cardCount} thẻ
                </label>
              </li>
            ))}
          </ul>
          {rows.length === 0 && <p>Không tìm thấy bộ dùng chung phù hợp.</p>}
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
          <nav aria-label="Phân trang xóa bộ dùng chung">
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
            <span>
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
        </>
      )}
    </section>
  );
}
