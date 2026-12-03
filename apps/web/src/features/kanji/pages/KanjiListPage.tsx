import Navbar from "../../../components/Navbar";
import "./KanjiListPage.css";
import "./KanjiExplorerPage.css";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link, useLocation, useNavigate } from "react-router";
import type { KanjiListItem, KanjiListResponse } from "@app/shared";
import { useAuth } from "../../../contexts/auth-context";
import {
  CONNECTION_ERROR,
  deleteKanji,
  fetchKanjiList,
  KANJI_NOT_FOUND,
  KANJI_PAGE_SIZE as PAGE_SIZE,
} from "../api";
import ConfirmDialog from "../components/ConfirmDialog";
import KanjiExplorer from "../components/KanjiExplorer";

// Sent by the add/edit pages when they navigate back to the list.
export type KanjiListLocationState = {
  message?: string;
  page?: number;
};

// Public page: guests and users can browse; only admins see the write actions.
function KanjiListPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const location = useLocation();
  const navigate = useNavigate();
  const locationState = location.state as KanjiListLocationState | null;

  const [page, setPage] = useState(locationState?.page ?? 1);
  const searchInput = useRef<HTMLInputElement>(null);
  const [input, setInput] = useState("");
  const [keyword, setKeyword] = useState("");
  const [jlpt, setJlpt] = useState<number>();
  const [data, setData] = useState<KanjiListResponse | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [statusMessage, setStatusMessage] = useState(
    locationState?.message ?? "",
  );

  // Bumped to refetch the current page (e.g. after a delete).
  const [reloadCount, setReloadCount] = useState(0);
  const [pendingDelete, setPendingDelete] = useState<KanjiListItem | null>(
    null,
  );
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  // Clear the one-time message so it does not reappear on reload.
  useEffect(() => {
    if (location.state) {
      void navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.state, location.pathname, navigate]);

  const requestKey = `${page}:${keyword}:${jlpt ?? ""}:${reloadCount}`;
  const isLoading = loadedKey !== requestKey;

  useEffect(() => {
    let cancelled = false;

    fetchKanjiList(page, PAGE_SIZE, keyword, jlpt)
      .then((result) => {
        if (cancelled) return;

        setData(result);
        setErrorMessage("");
        setLoadedKey(requestKey);
      })
      .catch((error: unknown) => {
        if (cancelled) return;

        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Không thể tải danh sách Kanji.",
        );
        setLoadedKey(requestKey);
      });

    return () => {
      cancelled = true;
    };
  }, [page, keyword, jlpt, requestKey]);

  function handleKeywordChange(value: string) {
    setKeyword(value);
    setPage(1);
    setStatusMessage("");
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    handleKeywordChange(input.trim());
  }

  function clearSearch() {
    setInput("");
    handleKeywordChange("");
    searchInput.current?.focus();
  }

  function openDeleteDialog(item: KanjiListItem) {
    setPendingDelete(item);
    setDeleteError("");
    setStatusMessage("");
  }

  const closeDeleteDialog = useCallback(() => {
    setPendingDelete(null);
    setDeleteError("");
  }, []);

  async function handleConfirmDelete() {
    if (!pendingDelete || isDeleting) return;

    setIsDeleting(true);
    setDeleteError("");

    try {
      await deleteKanji(pendingDelete.id);
      setPendingDelete(null);
      setStatusMessage("Xóa thành công!");
      refreshAfterDelete();
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : "Đã có lỗi xảy ra.";

      setDeleteError(
        message === CONNECTION_ERROR
          ? CONNECTION_ERROR
          : `Xóa thất bại! ${message}`,
      );

      // Someone else already deleted it: refresh so the row disappears.
      if (message === KANJI_NOT_FOUND) refreshAfterDelete();
    } finally {
      setIsDeleting(false);
    }
  }

  // Step back a page when the last row of a page was removed.
  function refreshAfterDelete() {
    if (page > 1 && data?.kanji.length === 1) {
      setPage((p) => p - 1);
    } else {
      setReloadCount((c) => c + 1);
    }
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  const [first, ...rest] = data?.kanji ?? [];
  const toolbar = (
    <div className="kanji-explorer-toolbar">
      {!isLoading && !errorMessage && data && (
        <p role="status">{data.total.toLocaleString("vi-VN")} kết quả</p>
      )}
      <label>
        Cấp độ JLPT
        <select
          value={jlpt ?? ""}
          onChange={(event) => {
            setJlpt(
              event.target.value ? Number(event.target.value) : undefined,
            );
            setPage(1);
            setStatusMessage("");
          }}
        >
          <option value="">Tất cả</option>
          {[5, 4, 3, 2, 1].map((level) => (
            <option key={level} value={level}>
              N{level}
            </option>
          ))}
        </select>
      </label>
    </div>
  );

  return (
    <div className="kanji-explorer-layout">
      <Navbar />
      <main className="kanji-main kanji-explorer-main">
        <header className="kanji-explorer-heading">
          <div>
            <h1>Tra cứu Kanji</h1>
            <p>Tìm kiếm, nhận biết và học Kanji theo JLPT.</p>
          </div>
          {isAdmin && (
            <Link to="/kanji/new" className="kanji-explorer-primary">
              + Thêm mới
            </Link>
          )}
        </header>

        <form
          className="kanji-explorer-search"
          role="search"
          onSubmit={submitSearch}
        >
          <div className="kanji-explorer-search-field">
            <span className="kanji-explorer-search-icon" aria-hidden="true" />
            <input
              ref={searchInput}
              type="search"
              value={input}
              maxLength={100}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Tìm Kanji hoặc bộ thủ, ví dụ: 学, 氵"
              aria-label="Tìm Kanji hoặc bộ thủ"
            />
            {(input || keyword) && (
              <button
                type="button"
                aria-label="Xóa tìm kiếm"
                onClick={clearSearch}
              >
                ×
              </button>
            )}
          </div>
          <button type="submit" className="kanji-explorer-primary">
            Tìm kiếm
          </button>
        </form>

        {statusMessage && (
          <p className="kanji-status" role="status">
            {statusMessage}
          </p>
        )}

        <section
          className="kanji-explorer"
          aria-label="Kết quả Kanji"
          aria-busy={isLoading}
        >
          {toolbar}
          {!isLoading && !errorMessage && first ? (
            <KanjiExplorer
              items={[first, ...rest]}
              page={page}
              onDelete={isAdmin ? openDeleteDialog : undefined}
            />
          ) : isLoading ? (
            <p className="kanji-explorer-state" role="status">
              Đang tải danh sách...
            </p>
          ) : errorMessage ? (
            <p className="kanji-explorer-state" role="alert">
              {errorMessage}
            </p>
          ) : (
            <p className="kanji-explorer-state" role="status">
              {keyword || jlpt
                ? "Không tìm thấy chữ Kanji phù hợp."
                : "Chưa có dữ liệu Kanji."}
            </p>
          )}
        </section>

        {!isLoading && !errorMessage && totalPages > 1 && (
          <nav className="kanji-pagination" aria-label="Phân trang Kanji">
            <button
              type="button"
              onClick={() => setPage((p) => p - 1)}
              disabled={page <= 1}
            >
              ← Trang trước
            </button>
            <span>
              Trang {page} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => p + 1)}
              disabled={page >= totalPages}
            >
              Trang sau →
            </button>
          </nav>
        )}
      </main>

      {pendingDelete && (
        <ConfirmDialog
          title="Xóa chữ Kanji"
          confirmLabel="Xóa"
          busyLabel="Đang xóa..."
          isBusy={isDeleting}
          errorMessage={deleteError}
          onConfirm={() => void handleConfirmDelete()}
          onCancel={closeDeleteDialog}
        >
          <p>
            Bạn có chắc chắn muốn xóa chữ Kanji{" "}
            <strong lang="ja">{pendingDelete.character}</strong> không?
          </p>
          <p>
            Các liên kết với từ vựng cũng sẽ bị xóa. Thao tác này không thể hoàn
            tác.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}

export default KanjiListPage;
