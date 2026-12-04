import KanjiBulkDelete from "../components/KanjiBulkDelete";
import Navbar from "../../../components/Navbar";
import BulkJlptReview from "../../../components/BulkJlptReview";
import BulkJlptToolbar from "../../../components/BulkJlptToolbar";
import CatalogQualityFilter from "../../../components/CatalogQualityFilter";
import CatalogSearch from "../../../components/CatalogSearch";
import CatalogJlptFilter from "../../../components/CatalogJlptFilter";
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
import {
  KANJI_GRADE_OPTIONS,
  kanjiQualityFilterSchema,
  type KanjiQualityFilter,
  type KanjiBulkMetadataInput,
  type KanjiAdminListItem,
  type KanjiListItem,
  type KanjiListResponse,
} from "@app/shared";
import { useAuth } from "../../../contexts/auth-context";
import {
  bulkUpdateKanjiMetadata,
  CONNECTION_ERROR,
  fetchAdminKanjiList,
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

const qualityLabels = {
  "missing-jlpt": "Chưa phân cấp JLPT (tùy chọn)",
  "missing-grade": "Chưa phân loại KANJIDIC2 (tùy chọn)",
  "missing-strokes": "Chưa có số nét",
  "missing-radical": "Chưa có bộ thủ",
  "missing-vocabulary-links": "Chưa liên kết từ vựng",
  "invalid-numeric-metadata": "Thông tin số ngoài phạm vi",
} satisfies Record<KanjiQualityFilter, string>;

function formatGrade(grade: number | null) {
  if (grade === null) return "Chưa phân loại";
  return (
    KANJI_GRADE_OPTIONS.find(({ value }) => value === grade)?.label ??
    `Mã ${grade}`
  );
}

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
  const [quality, setQuality] = useState<KanjiQualityFilter>();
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

  const [bulkIds, setBulkIds] = useState<Set<number>>(new Set());
  const [field, setField] = useState<KanjiBulkMetadataInput["field"]>("jlpt");
  const [target, setTarget] = useState("");
  const [review, setReview] = useState<{
    field: KanjiBulkMetadataInput["field"];
    value: number | null;
    items: { id: number; label: string; expected: number | null }[];
  }>();
  const [bulkError, setBulkError] = useState("");
  const [bulkPending, setBulkPending] = useState(false);
  const submitting = useRef(false);

  function clearSelection() {
    setBulkIds(new Set());
    setTarget("");
    setReview(undefined);
    setBulkError("");
  }

  function reload() {
    clearSelection();
    setReloadCount((count) => count + 1);
  }

  async function confirmBulk() {
    if (!isAdmin || !review || submitting.current || bulkError) return;
    submitting.current = true;
    setBulkPending(true);
    setStatusMessage("");
    try {
      const result = await bulkUpdateKanjiMetadata({
        field: review.field,
        value: review.value,
        items: review.items.map(({ id, expected }) => ({ id, expected })),
      });
      setStatusMessage(
        `Đã cập nhật phân loại cho ${result.matchedCount} chữ Kanji.`,
      );
      reload();
    } catch (error) {
      setBulkError(
        error instanceof Error
          ? error.message
          : "Không thể cập nhật phân loại Kanji.",
      );
    } finally {
      submitting.current = false;
      setBulkPending(false);
    }
  }

  // Clear the one-time message so it does not reappear on reload.
  useEffect(() => {
    if (location.state) {
      void navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.state, location.pathname, navigate]);

  const activeQuality = isAdmin ? quality : undefined;
  const requestKey = `${page}:${keyword}:${jlpt ?? ""}:${reloadCount}:${isAdmin}:${activeQuality ?? ""}`;
  const isLoading = loadedKey !== requestKey;

  useEffect(() => {
    let cancelled = false;

    const request = isAdmin
      ? fetchAdminKanjiList(page, PAGE_SIZE, keyword, jlpt, activeQuality)
      : fetchKanjiList(page, PAGE_SIZE, keyword, jlpt);
    request
      .then((result) => {
        if (cancelled) return;

        const lastPage = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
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
  }, [activeQuality, page, keyword, jlpt, requestKey, isAdmin]);

  function handleKeywordChange(value: string) {
    clearSelection();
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
    clearSelection();
    if (page > 1 && data?.kanji.length === 1) {
      setPage((p) => p - 1);
    } else {
      setReloadCount((c) => c + 1);
    }
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  const adminRows =
    data?.kanji.filter((item): item is KanjiAdminListItem => "grade" in item) ??
    [];
  const selectedItems = adminRows.filter(({ id }) => bulkIds.has(id));
  const canSelect =
    isAdmin &&
    !isLoading &&
    !errorMessage &&
    input.trim() === keyword &&
    adminRows.length > 0;
  const fieldLabel = field === "grade" ? "Phân loại KANJIDIC2" : "JLPT";
  const [first, ...rest] = data?.kanji ?? [];
  const toolbar = (
    <div className="kanji-explorer-toolbar">
      {!isLoading && !errorMessage && data && (
        <p role="status">{data.total.toLocaleString("vi-VN")} kết quả</p>
      )}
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

        <CatalogSearch
          inputRef={searchInput}
          label="Tìm Kanji hoặc bộ thủ"
          placeholder="Tìm Kanji hoặc bộ thủ, ví dụ: 学, 氵"
          value={input}
          maxLength={100}
          onChange={(value) => {
            clearSelection();
            setInput(value);
          }}
          onClear={input || keyword ? clearSearch : undefined}
          onSubmit={submitSearch}
          filter={
            <CatalogJlptFilter
              value={jlpt?.toString() ?? ""}
              onChange={(value) => {
                clearSelection();
                setJlpt(value ? Number(value) : undefined);
                setPage(1);
                setStatusMessage("");
              }}
            />
          }
        />

        {isAdmin && (
          <CatalogQualityFilter
            value={quality}
            options={kanjiQualityFilterSchema.options}
            labels={qualityLabels}
            allLabel="Tất cả Kanji"
            onChange={(next) => {
              clearSelection();
              setQuality(next);
              setPage(1);
              setStatusMessage("");
            }}
          />
        )}
        {activeQuality === "missing-vocabulary-links" && (
          <p>Chữ hiếm có thể chưa xuất hiện trong từ vựng của Yume.</p>
        )}

        {statusMessage && (
          <p className="kanji-status" role="status">
            {statusMessage}
          </p>
        )}

        {canSelect && (
          <BulkJlptToolbar
            count={selectedItems.length}
            pageCount={adminRows.length}
            target={target}
            fieldLabel={fieldLabel}
            options={field === "grade" ? KANJI_GRADE_OPTIONS : undefined}
            emptyLabel={field === "grade" ? "Chưa phân loại" : undefined}
            fieldPicker={
              <select
                aria-label="Trường cần cập nhật"
                value={field}
                onChange={(event) => {
                  setField(event.target.value === "grade" ? "grade" : "jlpt");
                  setTarget("");
                }}
              >
                <option value="jlpt">JLPT</option>
                <option value="grade">Phân loại KANJIDIC2</option>
              </select>
            }
            onSelectPage={(checked) =>
              setBulkIds(new Set(checked ? adminRows.map(({ id }) => id) : []))
            }
            onClear={clearSelection}
            onTarget={setTarget}
            onReview={() =>
              setReview({
                field,
                value: target === "none" ? null : Number(target),
                items: selectedItems.map((item) => ({
                  id: item.id,
                  label: item.character,
                  expected: item[field],
                })),
              })
            }
          />
        )}

        {canSelect && selectedItems.length > 0 && (
          <KanjiBulkDelete
            key={selectedItems.map((item) => item.id).join(":") + requestKey}
            ids={selectedItems.map((item) => item.id)}
            onDeleted={(count) => {
              setStatusMessage(`Đã xóa ${count} chữ Kanji.`);
              reload();
            }}
          />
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
              showMetadataIssues={activeQuality === "invalid-numeric-metadata"}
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
              {keyword || jlpt || activeQuality
                ? "Không tìm thấy chữ Kanji phù hợp."
                : "Chưa có dữ liệu Kanji."}
            </p>
          )}
        </section>

        {!isLoading && !errorMessage && totalPages > 1 && (
          <nav className="kanji-pagination" aria-label="Phân trang Kanji">
            <button
              type="button"
              onClick={() => {
                clearSelection();
                setPage((p) => p - 1);
              }}
              disabled={page <= 1}
            >
              ← Trang trước
            </button>
            <span>
              Trang {page} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => {
                clearSelection();
                setPage((p) => p + 1);
              }}
              disabled={page >= totalPages}
            >
              Trang sau →
            </button>
          </nav>
        )}
      </main>

      {isAdmin && review && (
        <BulkJlptReview
          items={review.items.map(({ id, label, expected }) => ({
            id,
            label,
            jlpt: expected,
          }))}
          jlpt={review.value}
          fieldLabel={review.field === "grade" ? "Phân loại KANJIDIC2" : "JLPT"}
          formatValue={review.field === "grade" ? formatGrade : undefined}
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
