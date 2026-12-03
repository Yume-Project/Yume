import { useEffect, useState } from "react";
import { Link } from "react-router";
import Navbar from "../../../components/Navbar";
import ConfirmDialog from "../../kanji/components/ConfirmDialog";
import { useAuth } from "../../../contexts/auth-context";
import {
  fetchReadingList,
  deleteReading,
  type ReadingListResponse,
  type ReadingPassage,
} from "../api";
import ReadingCatalogCard from "../components/ReadingCatalogCard";
import "./ReadingListPage.css";

const LEVELS = [null, 5, 4, 3, 2, 1];

export default function ReadingListPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";

  const [passages, setPassages] = useState<ReadingListResponse["passages"]>([]);
  const [level, setLevel] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // State cho việc xóa
  const [pendingDelete, setPendingDelete] = useState<ReadingPassage | null>(
    null,
  );
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  useEffect(() => {
    let isMounted = true;

    fetchReadingList()
      .then((data) => {
        if (isMounted) {
          setPassages(data.passages);
          setError("");
        }
      })
      .catch((err: unknown) => {
        if (isMounted) {
          setError(
            err instanceof Error
              ? err.message
              : "Không thể tải danh sách bài đọc.",
          );
        }
      })
      .finally(() => {
        if (isMounted) {
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const handleRetry = async () => {
    setLoading(true);
    setError("");

    try {
      const data = await fetchReadingList();
      setPassages(data.passages);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể tải danh sách bài đọc.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!pendingDelete) return;
    setIsDeleting(true);
    setDeleteError("");

    try {
      await deleteReading(pendingDelete.id);
      setPendingDelete(null);
      // Load lại danh sách sau khi xóa thành công
      await handleRetry();
    } catch (err: unknown) {
      setDeleteError(
        err instanceof Error ? err.message : "Lỗi khi xóa bài đọc.",
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const visiblePassages =
    level === null
      ? passages
      : passages.filter((passage) => passage.jlpt === level);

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

        <div className="reading-filters" role="group" aria-label="Cấp độ JLPT">
          <span aria-hidden="true">Cấp độ JLPT</span>
          <div className="reading-filter-options">
            {LEVELS.map((option) => (
              <button
                key={option ?? "all"}
                type="button"
                aria-pressed={level === option}
                onClick={() => setLevel(option)}
              >
                {option === null ? "Tất cả" : `N${option}`}
              </button>
            ))}
          </div>
        </div>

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
                onClick={() => void handleRetry()}
              >
                Thử lại
              </button>
            </div>
          ) : visiblePassages.length === 0 ? (
            <div className="reading-state" role="status">
              {level === null
                ? "Hiện chưa có bài đọc nào."
                : `Chưa có bài đọc ở cấp độ N${level}.`}
            </div>
          ) : (
            <div className="reading-grid">
              {visiblePassages.map((passage) => (
                <ReadingCatalogCard
                  key={passage.id}
                  passage={passage}
                  onDelete={
                    isAdmin ? () => setPendingDelete(passage) : undefined
                  }
                />
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Hộp thoại xác nhận xóa */}
      {pendingDelete && (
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
