import GrammarBulkDelete from "../components/GrammarBulkDelete";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import {
  GRAMMAR_KEYWORD_MAX_LENGTH,
  grammarQualityFilterSchema,
  type GrammarQualityFilter,
  type GrammarListItem,
  type GrammarListResponse,
} from "@app/shared";
import Navbar from "../../../components/Navbar";
import CatalogQualityFilter from "../../../components/CatalogQualityFilter";
import CatalogSearch from "../../../components/CatalogSearch";
import CatalogJlptFilter from "../../../components/CatalogJlptFilter";
import { useAuth } from "../../../contexts/auth-context";
import ConfirmDialog from "../../kanji/components/ConfirmDialog";
import {
  bulkUpdateGrammarJlpt,
  deleteGrammar,
  fetchGrammarList,
  GRAMMAR_PAGE_SIZE as PAGE_SIZE,
} from "../api";
import BulkJlptToolbar from "../../../components/BulkJlptToolbar";
import BulkJlptReview from "../../../components/BulkJlptReview";
import GrammarResults from "../components/GrammarResults";
import "./GrammarListPage.css";

// Carried to the detail page and back, so "Quay lại danh sách" restores the
// page and the search conditions the user had.
export type GrammarListLocationState = {
  page?: number;
  keyword?: string;
  jlpt?: string;
  quality?: GrammarQualityFilter;
  selectedId?: number;
  successMessage?: string;
};

// Wait for the user to stop typing before searching.
const SEARCH_DELAY_MS = 300;

const qualityLabels = {
  "missing-explanation": "Chưa có giải thích",
  "missing-examples": "Chưa có ví dụ",
  "missing-example-translation": "Có ví dụ thiếu bản dịch",
  "duplicate-pattern": "Trùng mẫu ngữ pháp cần xem xét",
} satisfies Record<GrammarQualityFilter, string>;

function GrammarListPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const restored = location.state as GrammarListLocationState | null;
  const { user, isLoading: authLoading } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const [selectedId] = useState(restored?.selectedId);

  const searchInput = useRef<HTMLInputElement>(null);
  const [page, setPage] = useState(
    restored?.page && restored.page > 0 ? restored.page : 1,
  );
  const [input, setInput] = useState(restored?.keyword ?? "");
  const [keyword, setKeyword] = useState(restored?.keyword ?? "");
  const [jlpt, setJlpt] = useState(restored?.jlpt ?? "");
  const [quality, setQuality] = useState(restored?.quality);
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
  const [bulkIds, setBulkIds] = useState<Set<number>>(new Set());
  const [targetLevel, setTargetLevel] = useState("");
  const [review, setReview] = useState<{
    items: GrammarListItem[];
    jlpt: number | null;
  }>();
  const [bulkError, setBulkError] = useState("");
  const [bulkPending, setBulkPending] = useState(false);
  const bulkSubmitting = useRef(false);

  function clearBulkSelection() {
    setBulkIds(new Set());
    setTargetLevel("");
    setReview(undefined);
    setBulkError("");
  }

  function reloadAfterBulk() {
    clearBulkSelection();
    setRefresh((value) => value + 1);
  }

  async function confirmBulkUpdate() {
    if (!isAdmin || !review || bulkSubmitting.current || bulkError) return;

    bulkSubmitting.current = true;
    setBulkPending(true);
    setSuccessMessage("");
    try {
      const { matchedCount } = await bulkUpdateGrammarJlpt({
        items: review.items.map(({ id, jlpt: currentLevel }) => ({
          id,
          expectedJlpt: currentLevel,
        })),
        jlpt: review.jlpt,
      });
      setSuccessMessage(`Đã cập nhật cấp độ JLPT cho ${matchedCount} mục.`);
      reloadAfterBulk();
    } catch (error) {
      setBulkError(
        error instanceof Error
          ? error.message
          : "Không thể cập nhật cấp độ JLPT.",
      );
    } finally {
      bulkSubmitting.current = false;
      setBulkPending(false);
    }
  }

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
      clearBulkSelection();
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

  const activeQuality = isAdmin ? quality : undefined;
  const waitingForAdmin = Boolean(quality && authLoading);
  const isFiltering = Boolean(keyword || jlpt || activeQuality);
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  // Keep page in range once the total is known; before the first response
  // keep the requested (possibly restored) page.
  const currentPage = data ? Math.min(page, totalPages) : page;
  const requestKey = `${currentPage}:${keyword}:${jlpt}:${refresh}:${activeQuality ?? ""}`;
  const isLoading = waitingForAdmin || loadedKey !== requestKey;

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
    if (waitingForAdmin) return;
    let cancelled = false;

    fetchGrammarList(
      currentPage,
      PAGE_SIZE,
      keyword,
      jlpt ? Number(jlpt) : undefined,
      activeQuality,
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
  }, [activeQuality, currentPage, keyword, jlpt, requestKey, waitingForAdmin]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = input.trim();
    if (trimmed === keyword) return;
    setKeyword(trimmed);
    setPage(1);
  }

  function clearSearch() {
    clearBulkSelection();
    setInput("");
    setKeyword("");
    setPage(1);
    searchInput.current?.focus();
  }

  const listState: GrammarListLocationState = {
    page: currentPage,
    keyword,
    jlpt,
    quality: activeQuality,
    selectedId,
  };
  const [first, ...rest] = data?.grammars ?? [];
  const selectedItems =
    data?.grammars.filter(({ id }) => bulkIds.has(id)) ?? [];
  const canSelect =
    isAdmin &&
    !isLoading &&
    !errorMessage &&
    Boolean(first) &&
    input.trim() === keyword;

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

        <CatalogSearch
          inputRef={searchInput}
          label="Tìm kiếm ngữ pháp"
          placeholder="Tìm theo tên, mẫu ngữ pháp hoặc ý nghĩa"
          value={input}
          maxLength={GRAMMAR_KEYWORD_MAX_LENGTH}
          onChange={(value) => {
            clearBulkSelection();
            setInput(value);
          }}
          onClear={input || keyword ? clearSearch : undefined}
          onSubmit={submitSearch}
          filter={
            <CatalogJlptFilter
              value={jlpt}
              onChange={(value) => {
                clearBulkSelection();
                setJlpt(value);
                setPage(1);
              }}
            />
          }
        />

        {isAdmin && (
          <CatalogQualityFilter
            value={quality}
            options={grammarQualityFilterSchema.options}
            labels={qualityLabels}
            allLabel="Tất cả ngữ pháp"
            onChange={(next) => {
              clearBulkSelection();
              setQuality(next);
              setPage(1);
              setSuccessMessage("");
            }}
          />
        )}
        {activeQuality === "duplicate-pattern" && (
          <p>
            Các mục có mẫu viết giống hệt nhau. Hãy đối chiếu cách dùng trước
            khi chỉnh sửa.
          </p>
        )}

        {successMessage && <p role="status">{successMessage}</p>}

        {canSelect && data && (
          <BulkJlptToolbar
            count={selectedItems.length}
            pageCount={data.grammars.length}
            target={targetLevel}
            onSelectPage={(checked) =>
              setBulkIds(
                new Set(checked ? data.grammars.map(({ id }) => id) : []),
              )
            }
            onClear={clearBulkSelection}
            onTarget={setTargetLevel}
            onReview={() => {
              setBulkError("");
              setReview({
                items: selectedItems,
                jlpt: targetLevel === "none" ? null : Number(targetLevel),
              });
            }}
          />
        )}

        {canSelect && selectedItems.length > 0 && (
          <GrammarBulkDelete
            key={selectedItems.map((item) => item.id).join(":") + requestKey}
            ids={selectedItems.map((item) => item.id)}
            onDeleted={(count) => {
              setSuccessMessage(`Đã xóa ${count} mục ngữ pháp.`);
              reloadAfterBulk();
            }}
          />
        )}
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
              bulkSelection={
                canSelect
                  ? {
                      ids: bulkIds,
                      onToggle: (id) =>
                        setBulkIds((current) => {
                          const next = new Set(current);
                          if (next.has(id)) next.delete(id);
                          else next.add(id);
                          return next;
                        }),
                    }
                  : undefined
              }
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
              onClick={() => {
                clearBulkSelection();
                setPage(currentPage - 1);
              }}
              disabled={currentPage <= 1}
            >
              ← Trang trước
            </button>
            <span>
              Trang {currentPage} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => {
                clearBulkSelection();
                setPage(currentPage + 1);
              }}
              disabled={currentPage >= totalPages}
            >
              Trang sau →
            </button>
          </nav>
        )}
      </main>
      {isAdmin && review && (
        <BulkJlptReview
          jlpt={review.jlpt}
          items={review.items.map(({ id, pattern, jlpt: level }) => ({
            id,
            label: pattern,
            jlpt: level,
          }))}
          pending={bulkPending}
          error={bulkError}
          onCancel={() => {
            if (bulkError) reloadAfterBulk();
            else setReview(undefined);
          }}
          onConfirm={() => void confirmBulkUpdate()}
          onReload={reloadAfterBulk}
        />
      )}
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
