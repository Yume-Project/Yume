import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import {
  GRAMMAR_KEYWORD_MAX_LENGTH,
  type GrammarListItem,
  type GrammarListResponse,
} from "@app/shared";
import Navbar from "../../../components/Navbar";
import { useAuth } from "../../../contexts/auth-context";
import ConfirmDialog from "../../kanji/components/ConfirmDialog";
import {
  deleteGrammar,
  fetchGrammarList,
  GRAMMAR_PAGE_SIZE as PAGE_SIZE,
} from "../api";
import GrammarResults from "../components/GrammarResults";
import "./GrammarListPage.css";

// Carried to the detail page and back, so "Quay lại danh sách" restores the
// page and the search conditions the user had.
export type GrammarListLocationState = {
  page?: number;
  keyword?: string;
  jlpt?: string;
  selectedId?: number;
  successMessage?: string;
};

// Wait for the user to stop typing before searching.
const SEARCH_DELAY_MS = 300;
const JLPT_OPTIONS = [5, 4, 3, 2, 1];

function GrammarListPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const restored = location.state as GrammarListLocationState | null;
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const [selectedId] = useState(restored?.selectedId);

  const searchInput = useRef<HTMLInputElement>(null);
  const [page, setPage] = useState(
    restored?.page && restored.page > 0 ? restored.page : 1,
  );
  const [input, setInput] = useState(restored?.keyword ?? "");
  const [keyword, setKeyword] = useState(restored?.keyword ?? "");
  const [jlpt, setJlpt] = useState(restored?.jlpt ?? "");
  const [data, setData] = useState<GrammarListResponse | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState("");

  const [pendingDelete, setPendingDelete] = useState<GrammarListItem | null>(
    null,
  );
  const [deleteError, setDeleteError] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [successMessage, setSuccessMessage] = useState(
    restored?.successMessage ?? "",
  );
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!restored?.successMessage) return;

    const state = { ...restored };
    delete state.successMessage;
    void navigate(location.pathname + location.search + location.hash, {
      replace: true,
      state,
    });
  }, [location, navigate, restored]);

  async function confirmDelete() {
    if (!isAdmin || !pendingDelete || isDeleting) return;

    setIsDeleting(true);
    setDeleteError("");
    try {
      await deleteGrammar(pendingDelete.id);
      setPendingDelete(null);
      setSuccessMessage("Đã xóa ngữ pháp thành công.");
      setRefresh((value) => value + 1);
    } catch (error) {
      setDeleteError(
        error instanceof Error
          ? error.message
          : "Không thể xóa dữ liệu ngữ pháp.",
      );
    } finally {
      setIsDeleting(false);
    }
  }

  const isFiltering = Boolean(keyword || jlpt);
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  // Keep page in range once the total is known; before the first response
  // keep the requested (possibly restored) page.
  const currentPage = data ? Math.min(page, totalPages) : page;
  const requestKey = `${currentPage}:${keyword}:${jlpt}:${refresh}`;
  const isLoading = loadedKey !== requestKey;

  // Apply the typed keyword after a short pause. Only a real change resets
  // the page, so a restored page survives the first render.
  useEffect(() => {
    const trimmed = input.trim();
    if (trimmed === keyword) return;

    const timer = setTimeout(() => {
      setKeyword(trimmed);
      setPage(1);
    }, SEARCH_DELAY_MS);

    return () => clearTimeout(timer);
  }, [input, keyword]);

  useEffect(() => {
    let cancelled = false;

    fetchGrammarList(
      currentPage,
      PAGE_SIZE,
      keyword,
      jlpt ? Number(jlpt) : undefined,
    )
      .then((result) => {
        if (cancelled) return;

        setData(result);
        setPage(
          Math.min(
            currentPage,
            Math.max(1, Math.ceil(result.total / PAGE_SIZE)),
          ),
        );
        setErrorMessage("");
        setLoadedKey(requestKey);
      })
      .catch((error: unknown) => {
        if (cancelled) return;

        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Không thể tải danh sách ngữ pháp.",
        );
        setLoadedKey(requestKey);
      });

    return () => {
      cancelled = true;
    };
  }, [currentPage, keyword, jlpt, requestKey]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = input.trim();
    if (trimmed === keyword) return;
    setKeyword(trimmed);
    setPage(1);
  }

  function clearSearch() {
    setInput("");
    setKeyword("");
    setPage(1);
    searchInput.current?.focus();
  }

  const listState: GrammarListLocationState = {
    page: currentPage,
    keyword,
    jlpt,
    selectedId,
  };
  const [first, ...rest] = data?.grammars ?? [];

  return (
    <div className="grammar-lookup-layout">
      <Navbar />

      <main className="grammar-lookup">
        <header className="grammar-lookup-heading">
          <div>
            <h1>Tra cứu ngữ pháp</h1>
            <p>Tra cứu và ôn tập các mẫu ngữ pháp tiếng Nhật theo JLPT.</p>
          </div>
          {isAdmin && (
            <Link
              to="/admin/grammar/create"
              className="grammar-lookup-action grammar-lookup-action--primary"
              state={listState}
            >
              + Thêm ngữ pháp
            </Link>
          )}
        </header>

        <form
          className="grammar-lookup-search"
          role="search"
          onSubmit={submitSearch}
        >
          <div className="grammar-lookup-search-field">
            <span className="grammar-lookup-search-icon" aria-hidden="true" />
            <input
              ref={searchInput}
              type="search"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Tìm theo tên, mẫu ngữ pháp hoặc ý nghĩa"
              aria-label="Tìm kiếm ngữ pháp"
              maxLength={GRAMMAR_KEYWORD_MAX_LENGTH}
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

          <label className="grammar-lookup-filter">
            JLPT
            <select
              value={jlpt}
              onChange={(event) => {
                setJlpt(event.target.value);
                setPage(1);
              }}
            >
              <option value="">Tất cả</option>
              {JLPT_OPTIONS.map((level) => (
                <option key={level} value={level}>
                  N{level}
                </option>
              ))}
            </select>
          </label>

          <button type="submit" className="grammar-lookup-search-submit">
            Tìm kiếm
          </button>
        </form>

        {successMessage && <p role="status">{successMessage}</p>}

        <section aria-label="Kết quả ngữ pháp" aria-busy={isLoading}>
          {isLoading ? (
            <p className="grammar-lookup-state" role="status">
              Đang tải danh sách...
            </p>
          ) : errorMessage ? (
            <p className="grammar-lookup-state grammar-error" role="alert">
              {errorMessage}
            </p>
          ) : first && data ? (
            <GrammarResults
              items={[first, ...rest]}
              total={data.total}
              listState={listState}
              onDelete={
                isAdmin
                  ? (grammar) => {
                      setDeleteError("");
                      setPendingDelete(grammar);
                    }
                  : undefined
              }
            />
          ) : (
            <p className="grammar-lookup-state" role="status">
              {isFiltering
                ? "Không tìm thấy ngữ pháp phù hợp"
                : "Chưa có dữ liệu ngữ pháp nào trong hệ thống"}
            </p>
          )}
        </section>

        {!isLoading && !errorMessage && totalPages > 1 && (
          <nav className="grammar-pagination" aria-label="Phân trang">
            <button
              type="button"
              onClick={() => setPage(currentPage - 1)}
              disabled={currentPage <= 1}
            >
              ← Trang trước
            </button>
            <span>
              Trang {currentPage} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage(currentPage + 1)}
              disabled={currentPage >= totalPages}
            >
              Trang sau →
            </button>
          </nav>
        )}
      </main>
      {isAdmin && pendingDelete && (
        <ConfirmDialog
          title="Xóa ngữ pháp"
          confirmLabel="Xóa ngữ pháp"
          busyLabel="Đang xóa..."
          isBusy={isDeleting}
          errorMessage={deleteError}
          onConfirm={() => void confirmDelete()}
          onCancel={() => {
            if (!isDeleting) setPendingDelete(null);
          }}
        >
          <p>
            Bạn có chắc chắn muốn xóa ngữ pháp{" "}
            <strong>{pendingDelete.title}</strong> không?
          </p>
          <p>Các ví dụ thuộc ngữ pháp này cũng sẽ bị xóa.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

export default GrammarListPage;
