import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import type { WordListResponse, WordLookup } from "@app/shared";
import Navbar from "../../../components/Navbar";
import WordListItem from "../components/WordListItem";
import WordPreview from "../components/WordPreview";
import ConfirmDialog from "../../kanji/components/ConfirmDialog";
import { useAuth } from "../../../contexts/auth-context";
import { fetchWordList, WORDS_PAGE_SIZE, deleteWord } from "../api";
import "./WordsPage.css";
import "./WordLookupPage.css";

function WordLookupPage() {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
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

  const requestKey = `${query}:${page}:${refreshKey}`;
  const isLoading = loadedKey !== requestKey;

  useEffect(() => {
    let cancelled = false;
    fetchWordList(query, page, WORDS_PAGE_SIZE)
      .then((result) => {
        if (cancelled) return;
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
  }, [page, query, requestKey]);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setQuery(input.trim());
  }

  function clearSearch() {
    setInput("");
    setPage(1);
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
      // Tăng refreshKey để useEffect tự động gọi lại API lấy danh sách mới
      setRefreshKey((prev) => prev + 1);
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

        <form
          className="word-lookup-search"
          role="search"
          onSubmit={handleSearch}
        >
          <div className="word-lookup-search-field">
            <span className="word-lookup-search-icon" aria-hidden="true" />
            <input
              ref={inputRef}
              aria-label="Từ khóa"
              type="search"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ví dụ: 日本語, にほんご, tiếng Nhật"
              autoComplete="off"
            />
            {(input || query) && (
              <button
                type="button"
                aria-label="Xóa từ khóa"
                onClick={clearSearch}
              >
                ×
              </button>
            )}
          </div>
          <button
            type="submit"
            className="word-lookup-primary"
            disabled={isLoading}
          >
            {isLoading ? "Đang tìm..." : "Tìm kiếm"}
          </button>
        </form>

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
                      <WordListItem
                        word={word}
                        selected={word.id === selectedId}
                        onSelect={() => setSelectedId(word.id)}
                      />
                      {user?.role === "ADMIN" && (
                        <div className="word-lookup-admin">
                          <Link
                            to={`/words/${word.id}/edit`}
                            aria-label={`Sửa ${word.text}`}
                          >
                            Sửa
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleDeleteClick(word)}
                            aria-label={`Xóa ${word.text}`}
                          >
                            Xóa
                          </button>
                        </div>
                      )}
                      {word.id === selectedId && (
                        <div className="word-lookup-mobile-preview">
                          <WordPreview word={word} />
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="word-lookup-desktop-preview">
                <WordPreview word={selectedWord} />
              </div>
            </div>
          ) : (
            <div className="words-state words-empty" role="status">
              <strong>Không tìm thấy từ vựng phù hợp</strong>
              <span>Thử một từ khóa khác bằng tiếng Nhật hoặc tiếng Việt.</span>
            </div>
          )}

          {!isLoading && !errorMessage && totalPages > 1 && (
            <nav className="words-pagination" aria-label="Phân trang từ vựng">
              <button
                type="button"
                onClick={() => setPage((current) => current - 1)}
                disabled={page <= 1}
              >
                ← Trang trước
              </button>
              <span>
                Trang <strong>{page}</strong> / {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((current) => current + 1)}
                disabled={page >= totalPages}
              >
                Trang sau →
              </button>
            </nav>
          )}
        </section>
      </main>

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
