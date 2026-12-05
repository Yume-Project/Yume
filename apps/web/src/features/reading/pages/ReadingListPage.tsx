import ReadingBulkDelete from "../components/ReadingBulkDelete";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import {
  readingQualityFilterSchema,
  type ReadingQualityFilter,
} from "@app/shared";
import Navbar from "../../../components/Navbar";
import BulkJlptReview from "../../../components/BulkJlptReview";
import BulkJlptToolbar from "../../../components/BulkJlptToolbar";
import CatalogQualityFilter from "../../../components/CatalogQualityFilter";
import CatalogJlptFilter from "../../../components/CatalogJlptFilter";
import ConfirmDialog from "../../kanji/components/ConfirmDialog";
import { useAuth } from "../../../contexts/auth-context";
import {
  bulkUpdateReadingJlpt,
  fetchAdminReadingList,
  fetchReadingList,
  deleteReading,
  type ReadingListResponse,
  type ReadingPassage,
} from "../api";
import ReadingCatalogCard from "../components/ReadingCatalogCard";
import "./ReadingListPage.css";

const qualityLabels = {
  "missing-translation": "Chưa có bản dịch",
  "missing-questions": "Chưa có câu hỏi",
  "invalid-answer-index": "Chỉ số đáp án không hợp lệ",
  "duplicate-answer-options": "Có lựa chọn trùng lặp",
} satisfies Record<ReadingQualityFilter, string>;

export default function ReadingListPage() {
  const { user, isLoading: authLoading } = useAuth();
  const isAdmin = user?.role === "ADMIN";

  const [passages, setPassages] = useState<ReadingListResponse["passages"]>([]);
  const [level, setLevel] = useState<number | null>(null);
  const [quality, setQuality] = useState<ReadingQualityFilter>();
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [loadedKey, setLoadedKey] = useState<string>();
  const [error, setError] = useState("");
  const [pendingDelete, setPendingDelete] = useState<ReadingPassage | null>(
    null,
  );
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [target, setTarget] = useState("");
  const [review, setReview] = useState<{
    items: ReadingPassage[];
    jlpt: number | null;
  }>();
  const [bulkError, setBulkError] = useState("");
  const [bulkPending, setBulkPending] = useState(false);
  const [success, setSuccess] = useState("");
  const submitting = useRef(false);

  const adminLevel = isAdmin ? level : null;
  const activeQuality = isAdmin ? quality : undefined;
  const requestKey = `${isAdmin}:${page}:${adminLevel ?? ""}:${refresh}:${activeQuality ?? ""}`;
  const loading = authLoading || loadedKey !== requestKey;

  useEffect(() => {
    if (authLoading) return;
    let active = true;

    async function load() {
      try {
        if (isAdmin) {
          const data = await fetchAdminReadingList(
            page,
            adminLevel,
            activeQuality,
          );
          if (!active) return;
          const lastPage = Math.max(1, Math.ceil(data.total / data.pageSize));
          if (page > lastPage) {
            setPage(lastPage);
            return;
          }
          setTotalPages(lastPage);
          setPassages(data.passages);
        } else {
          const data = await fetchReadingList();
          if (!active) return;
          setPassages(data.passages);
        }
        setError("");
        setLoadedKey(requestKey);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Không thể tải danh sách bài đọc.",
        );
        setLoadedKey(requestKey);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [activeQuality, adminLevel, authLoading, isAdmin, page, requestKey]);

  function clearSelection() {
    setSelectedIds(new Set());
    setTarget("");
    setReview(undefined);
    setBulkError("");
  }

  function reload() {
    clearSelection();
    setRefresh((current) => current + 1);
  }

  async function handleDeleteConfirm() {
    if (!isAdmin || !pendingDelete || isDeleting) return;
    setIsDeleting(true);
    setDeleteError("");

    try {
      await deleteReading(pendingDelete.id);
      setPendingDelete(null);
      reload();
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : "Lỗi khi xóa bài đọc.",
      );
    } finally {
      setIsDeleting(false);
    }
  }

  async function confirmBulk() {
    if (!isAdmin || !review || bulkError || submitting.current) return;
    submitting.current = true;
    setBulkPending(true);
    setSuccess("");
    try {
      const { matchedCount } = await bulkUpdateReadingJlpt({
        items: review.items.map(({ id, jlpt }) => ({ id, expectedJlpt: jlpt })),
        jlpt: review.jlpt,
      });
      setSuccess(`Đã cập nhật cấp độ JLPT cho ${matchedCount} bài đọc.`);
      reload();
    } catch (err) {
      setBulkError(
        err instanceof Error ? err.message : "Không thể cập nhật cấp độ JLPT.",
      );
    } finally {
      submitting.current = false;
      setBulkPending(false);
    }
  }

  const visiblePassages =
    isAdmin || level === null
      ? passages
      : passages.filter((passage) => passage.jlpt === level);
  const selectedItems = visiblePassages.filter(({ id }) => selectedIds.has(id));
  const canSelect = isAdmin && !loading && !error && visiblePassages.length > 0;

  return (
    <div className="reading-catalog">
      <Navbar />

      <main className="reading-main reading-catalog-main">
        <header className="reading-catalog-heading">
          <div>
            <h1>Luyện đọc tiếng Nhật</h1>
            <p>Chọn bài đọc theo cấp độ JLPT của bạn.</p>
          </div>
          {isAdmin && (
            <Link to="/reading/new" className="reading-catalog-primary">
              + Thêm bài đọc
            </Link>
          )}
        </header>

        <div className="reading-filters">
          <CatalogJlptFilter
            value={level?.toString() ?? ""}
            onChange={(value) => {
              clearSelection();
              setPage(1);
              setLevel(value ? Number(value) : null);
            }}
          />
        </div>

        {isAdmin && (
          <CatalogQualityFilter
            value={quality}
            options={readingQualityFilterSchema.options}
            labels={qualityLabels}
            allLabel="Tất cả bài đọc"
            onChange={(next) => {
              clearSelection();
              setQuality(next);
              setSuccess("");
              setPage(1);
            }}
          />
        )}

        {success && <p role="status">{success}</p>}
        {canSelect && (
          <BulkJlptToolbar
            count={selectedItems.length}
            pageCount={visiblePassages.length}
            target={target}
            onSelectPage={(checked) =>
              setSelectedIds(
                new Set(checked ? visiblePassages.map(({ id }) => id) : []),
              )
            }
            onClear={clearSelection}
            onTarget={setTarget}
            onReview={() =>
              setReview({
                items: selectedItems,
                jlpt: target === "none" ? null : Number(target),
              })
            }
          />
        )}
        {canSelect && selectedItems.length > 0 && (
          <ReadingBulkDelete
            key={selectedItems.map((item) => item.id).join(":") + requestKey}
            ids={selectedItems.map((item) => item.id)}
            onDeleted={(count) => {
              setSuccess(`Đã xóa ${count} bài đọc.`);
              reload();
            }}
          />
        )}
        <section aria-label="Danh sách bài đọc" aria-busy={loading}>
          {loading ? (
            <div className="reading-state" role="status">
              Đang tải danh sách bài đọc...
            </div>
          ) : error ? (
            <div className="reading-state reading-error" role="alert">
              <p>{error}</p>
              <button
                type="button"
                className="reading-catalog-primary"
                onClick={reload}
              >
                Thử lại
              </button>
            </div>
          ) : visiblePassages.length === 0 ? (
            <div className="reading-state" role="status">
              {activeQuality
                ? "Không tìm thấy bài đọc phù hợp với bộ lọc chất lượng."
                : level === null
                  ? "Hiện chưa có bài đọc nào."
                  : `Chưa có bài đọc ở cấp độ N${level}.`}
            </div>
          ) : (
            <div className="reading-grid">
              {visiblePassages.map((passage) => (
                <ReadingCatalogCard
                  key={passage.id}
                  passage={passage}
                  qualityNote={
                    passage.qualityIssueCount &&
                    activeQuality === "invalid-answer-index"
                      ? `${passage.qualityIssueCount} câu có chỉ số đáp án không hợp lệ`
                      : passage.qualityIssueCount &&
                          activeQuality === "duplicate-answer-options"
                        ? `${passage.qualityIssueCount} câu có lựa chọn trùng lặp`
                        : undefined
                  }

                  bulkSelection={
                    canSelect
                      ? {
                          checked: selectedIds.has(passage.id),
                          onToggle: () =>
                            setSelectedIds((previous) => {
                              const next = new Set(previous);
                              if (next.has(passage.id)) next.delete(passage.id);
                              else next.add(passage.id);
                              return next;
                            }),
                        }
                      : undefined
                  }
                  onDelete={
                    isAdmin ? () => setPendingDelete(passage) : undefined
                  }
                />
              ))}
            </div>
          )}
        </section>
        {isAdmin && !loading && !error && totalPages > 1 && (
          <nav
            className="reading-admin-pagination"
            aria-label="Phân trang bài đọc"
          >
            <button
              type="button"
              className="bulk-jlpt-action"
              disabled={page <= 1}
              onClick={() => {
                clearSelection();
                setPage(page - 1);
              }}
            >
              ← Trang trước
            </button>
            <span>
              Trang {page} / {totalPages}
            </span>
            <button
              type="button"
              className="bulk-jlpt-action"
              disabled={page >= totalPages}
              onClick={() => {
                clearSelection();
                setPage(page + 1);
              }}
            >
              Trang sau →
            </button>
          </nav>
        )}
      </main>

      {isAdmin && review && (
        <BulkJlptReview
          items={review.items.map(({ id, title, jlpt }) => ({
            id,
            label: title,
            jlpt,
          }))}
          jlpt={review.jlpt}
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

      {/* Hộp thoại xác nhận xóa */}
      {isAdmin && pendingDelete && (
        <ConfirmDialog
          title="Xóa bài đọc"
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
          Bạn có chắc chắn muốn xóa bài đọc{" "}
          <strong>{pendingDelete.title}</strong> không? Hành động này không thể
          hoàn tác.
        </ConfirmDialog>
      )}
    </div>
  );
}
