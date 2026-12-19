import WordBulkDelete from "../components/WordBulkDelete";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link, useSearchParams } from "react-router";
import {
  invertWordJlpt,
  wordQualityFilterSchema,
  type WordQualityFilter,
  type WordListResponse,
  type WordLookup,
} from "@app/shared";
import Navbar from "../../../components/Navbar";
import BulkJlptReview from "../../../components/BulkJlptReview";
import BulkJlptToolbar from "../../../components/BulkJlptToolbar";
import CatalogQualityFilter from "../../../components/CatalogQualityFilter";
import CatalogSearch from "../../../components/CatalogSearch";
import WordListItem from "../components/WordListItem";
import WordPreview from "../components/WordPreview";
import ConfirmDialog from "../../kanji/components/ConfirmDialog";
import { useAuth } from "../../../contexts/auth-context";
import {
  fetchWordList,
  fetchWordQualityList,
  WORDS_PAGE_SIZE,
  deleteWord,
  bulkUpdateWordJlpt,
} from "../api";
import "./WordsPage.css";
import "./WordLookupPage.css";
import "../../../components/Editorial.css";
import "./EditorialWords.css";

const qualityLabels = {
  "unclassified-jlpt": "Chưa phân cấp JLPT (tùy chọn)",
  "missing-vietnamese-gloss": "Chưa có nghĩa tiếng Việt",
  "missing-reading": "Chưa có cách đọc",
  "invalid-primary-reading": "Cách đọc chính chưa hợp lệ",
  "duplicate-spelling": "Trùng cách viết cần xem xét",
} satisfies Record<WordQualityFilter, string>;

function WordLookupPage() {
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";
  const requestedPage = Number(params.get("page") ?? 1);
  const page =
    Number.isSafeInteger(requestedPage) && requestedPage > 0
      ? requestedPage
      : 1;
  const [input, setInput] = useState(query);
  const [previousQuery, setPreviousQuery] = useState(query);
  if (previousQuery !== query) {
    setPreviousQuery(query);
    setInput(query);
  }
  function setQuery(next: string) {
    setParams((previous) => {
      const updated = new URLSearchParams(previous);
      if (next) updated.set("q", next);
      else updated.delete("q");
      updated.delete("page");
      return updated;
    });
  }
  const setPage = useCallback(
    (next: number | ((current: number) => number)) => {
      const value = typeof next === "function" ? next(page) : next;
      setParams((previous) => {
        const updated = new URLSearchParams(previous);
        if (value > 1) updated.set("page", String(value));
        else updated.delete("page");
        return updated;
      });
    },
    [page, setParams],
  );
  const [quality, setQuality] = useState<WordQualityFilter>();
  const inputRef = useRef<HTMLInputElement>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [data, setData] = useState<WordListResponse | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const { user } = useAuth();

  // State cho việc xóa
  const [pendingDelete, setPendingDelete] = useState<WordLookup | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0); // Dùng để trigger load lại data

  const [bulkIds, setBulkIds] = useState<Set<number>>(new Set());
  const [target, setTarget] = useState("");
  const [review, setReview] = useState<{
    items: { id: number; label: string; jlpt: number | null }[];
    jlpt: number | null;
  }>();
  const [bulkError, setBulkError] = useState("");
  const [bulkPending, setBulkPending] = useState(false);
  const [bulkSuccess, setBulkSuccess] = useState("");
  const submitting = useRef(false);
  const isAdmin = user?.role === "ADMIN";

  function clearSelection() {
    setBulkIds(new Set());
    setTarget("");
    setReview(undefined);
    setBulkError("");
  }

  function reload() {
    clearSelection();
    setRefreshKey((previous) => previous + 1);
  }

  async function confirmBulk() {
    if (!isAdmin || !review || submitting.current || bulkError) return;
    submitting.current = true;
    setBulkPending(true);
    setBulkSuccess("");
    try {
      const result = await bulkUpdateWordJlpt({
        items: review.items.map(({ id, jlpt }) => ({ id, expectedJlpt: jlpt })),
        jlpt: review.jlpt,
      });
      setBulkSuccess(`Đã cập nhật cấp độ JLPT cho ${result.matchedCount} mục.`);
      reload();
    } catch (error) {
      setBulkError(
        error instanceof Error
          ? error.message
          : "Không thể cập nhật cấp độ JLPT.",
      );
    } finally {
      submitting.current = false;
      setBulkPending(false);
    }
  }

  const activeQuality = isAdmin ? quality : undefined;
  const requestKey = `${query}:${page}:${refreshKey}:${activeQuality ?? ""}`;
  const isLoading = loadedKey !== requestKey;

  useEffect(() => {
    let cancelled = false;
    const request = activeQuality
      ? fetchWordQualityList(query, page, activeQuality)
      : fetchWordList(query, page, WORDS_PAGE_SIZE);
    request
      .then((result) => {
        if (cancelled) return;
        const lastPage = Math.max(1, Math.ceil(result.total / result.pageSize));
        if (activeQuality && page > lastPage) {
          setPage(lastPage);
          return;
        }
        setData(result);
        setSelectedId(result.words[0]?.id ?? null);
        setErrorMessage("");
        setLoadedKey(requestKey);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Không thể tải danh sách từ vựng.",
        );
        setLoadedKey(requestKey);
      });

    return () => {
      cancelled = true;
    };
  }, [activeQuality, page, query, requestKey, setPage]);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearSelection();
    setQuery(input.trim());
  }

  function clearSearch() {
    clearSelection();
    setInput("");
    setQuery("");
    inputRef.current?.focus();
  }

  // Xử lý khi bấm nút Xóa (mở Dialog)
  function handleDeleteClick(word: WordLookup) {
    setPendingDelete(word);
    setDeleteError("");
  }

  // Xử lý khi xác nhận Xóa trong Dialog
  async function handleDeleteConfirm() {
    if (!pendingDelete) return;

    setIsDeleting(true);
    setDeleteError("");

    try {
      await deleteWord(pendingDelete.id);
      setPendingDelete(null);
      reload();
    } catch (err: unknown) {
      setDeleteError(err instanceof Error ? err.message : "Lỗi khi xóa.");
    } finally {
      setIsDeleting(false);
    }
  }

  const totalPages = data
    ? Math.max(1, Math.ceil(data.total / WORDS_PAGE_SIZE))
    : 1;

  const selectedWord = data?.words.find((word) => word.id === selectedId);
  const onDelete = isAdmin ? handleDeleteClick : undefined;
  const selectedWords = data?.words.filter(({ id }) => bulkIds.has(id)) ?? [];
  const canSelect =
    isAdmin && !isLoading && !errorMessage && input.trim() === query;

  return (
    <div className="word-lookup-layout">
      <Navbar />
      <main className="word-lookup">
        <header className="word-lookup-heading">
          <div>
            <h1>Tra cứu từ vựng</h1>
            <p>Tìm nghĩa và cách đọc của từ vựng tiếng Nhật.</p>
          </div>
          {user?.role === "ADMIN" && (
            <Link to="/words/new" className="word-lookup-primary">
              + Thêm từ mới
            </Link>
          )}
        </header>

        <CatalogSearch
          inputRef={inputRef}
          label="Từ khóa"
          placeholder="Ví dụ: 日本語, にほんご, tiếng Nhật"
          value={input}
          onChange={(value) => {
            clearSelection();
            setInput(value);
          }}
          onClear={input || query ? clearSearch : undefined}
          onSubmit={handleSearch}
          submitLabel={isLoading ? "Đang tìm..." : "Tìm kiếm"}
          submitting={isLoading}
        />

        {isAdmin && (
          <CatalogQualityFilter
            value={quality}
            options={wordQualityFilterSchema.options}
            labels={qualityLabels}
            allLabel="Tất cả từ vựng"
            onChange={(next) => {
              clearSelection();
              setBulkSuccess("");
              setQuality(next);
              setPage(1);
            }}
          />
        )}

        {activeQuality === "duplicate-spelling" && (
          <p>
            Các mục có cách viết giống hệt nhau. Hãy đối chiếu cách đọc và nghĩa
            trước khi chỉnh sửa.
          </p>
        )}

        {bulkSuccess && <p role="status">{bulkSuccess}</p>}
        {canSelect && data && data.words.length > 0 && (
          <BulkJlptToolbar
            count={selectedWords.length}
            pageCount={data.words.length}
            target={target}
            onSelectPage={(checked) =>
              setBulkIds(new Set(checked ? data.words.map(({ id }) => id) : []))
            }
            onClear={clearSelection}
            onTarget={setTarget}
            onReview={() =>
              setReview({
                items: selectedWords.map(({ id, text, jlpt }) => ({
                  id,
                  label: text,
                  jlpt: invertWordJlpt(jlpt),
                })),
                jlpt: target === "none" ? null : Number(target),
              })
            }
          />
        )}
        {canSelect && selectedWords.length > 0 && (
          <WordBulkDelete
            key={selectedWords.map((word) => word.id).join(":") + requestKey}
            ids={selectedWords.map((word) => word.id)}
            onDeleted={(count) => {
              setBulkSuccess(`Đã xóa ${count} từ vựng.`);
              reload();
            }}
          />
        )}
        <section aria-label="Kết quả tra cứu" aria-busy={isLoading}>
          {isLoading ? (
            <div className="words-state" role="status">
              <span className="words-spinner" aria-hidden="true" />
              Đang tải từ vựng...
            </div>
          ) : errorMessage ? (
            <div className="words-state words-error" role="alert">
              {errorMessage}
            </div>
          ) : data && selectedWord ? (
            <div className="word-lookup-results">
              <div className="word-lookup-list-pane">
                <h2 className="word-lookup-count">
                  {data.total.toLocaleString("vi-VN")} kết quả
                  {query && (
                    <>
                      {" "}
                      cho <strong>“{query}”</strong>
                    </>
                  )}
                </h2>
                <ul className="word-lookup-list">
                  {data.words.map((word) => (
                    <li key={word.id}>
                      {canSelect && (
                        <label className="bulk-jlpt-checkbox">
                          <input
                            type="checkbox"
                            aria-label={`Chọn từ ${word.text}`}
                            checked={bulkIds.has(word.id)}
                            onChange={() =>
                              setBulkIds((previous) => {
                                const next = new Set(previous);
                                if (next.has(word.id)) next.delete(word.id);
                                else next.add(word.id);
                                return next;
                              })
                            }
                          />
                        </label>
                      )}
                      {activeQuality === "invalid-primary-reading" &&
                        word.primaryReadingReview && (
                          <p className="word-quality-indicator">
                            Đã đánh dấu {word.primaryReadingReview.markedCount}{" "}
                            cách đọc chính
                            {word.primaryReadingReview.hasBlankPrimary &&
                              " · Có cách đọc chính để trống"}
                          </p>
                        )}
                      <WordListItem
                        word={word}
                        selected={word.id === selectedId}
                        onSelect={() => setSelectedId(word.id)}
                      />
                      {word.id === selectedId && (
                        <div className="word-lookup-mobile-preview">
                          <WordPreview word={word} onDelete={onDelete} />
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
                {!isLoading && !errorMessage && totalPages > 1 && (
                  <nav
                    className="words-pagination"
                    aria-label="Phân trang từ vựng"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        clearSelection();
                        setPage((current) => current - 1);
                      }}
                      disabled={page <= 1}
                    >
                      ← Trang trước
                    </button>
                    <span>
                      Trang <strong>{page}</strong> / {totalPages}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        clearSelection();
                        setPage((current) => current + 1);
                      }}
                      disabled={page >= totalPages}
                    >
                      Trang sau →
                    </button>
                  </nav>
                )}
              </div>
              <div className="word-lookup-desktop-preview">
                <WordPreview word={selectedWord} onDelete={onDelete} />
              </div>
            </div>
          ) : (
            <div className="words-state words-empty" role="status">
              <strong>Không tìm thấy từ vựng phù hợp</strong>
              <span>
                {activeQuality
                  ? "Thử chọn tiêu chí khác hoặc bỏ bộ lọc chất lượng dữ liệu."
                  : "Thử một từ khóa khác bằng tiếng Nhật hoặc tiếng Việt."}
              </span>
            </div>
          )}
        </section>
      </main>

      {isAdmin && review && (
        <BulkJlptReview
          {...review}
          pending={bulkPending}
          error={bulkError}
          onCancel={() => {
            if (bulkError) reload();
            else setReview(undefined);
          }}
          onConfirm={() => void confirmBulk()}
          onReload={reload}
        />
      )}
      {pendingDelete && (
        <ConfirmDialog
          title="Xóa từ vựng"
          confirmLabel="Xóa"
          busyLabel="Đang xóa..."
          isBusy={isDeleting}
          errorMessage={deleteError}
          onConfirm={handleDeleteConfirm}
          onCancel={() => {
            setPendingDelete(null);
            setDeleteError("");
          }}
        >
          Bạn có chắc chắn muốn xóa từ vựng{" "}
          <strong>{pendingDelete.text}</strong> không? Hành động này không thể
          hoàn tác.
        </ConfirmDialog>
      )}
    </div>
  );
}

export default WordLookupPage;
