import { useEffect, useRef, useState } from "react";
import type { ReadingBulkDeletePreview } from "@app/shared";
import { previewReadingDeletion, applyReadingDeletion } from "../api";

export default function ReadingBulkDelete({
  ids,
  onDeleted,
}: {
  ids: number[];
  onDeleted: (count: number) => void;
}) {
  const [preview, setPreview] = useState<ReadingBulkDeletePreview>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  async function submit(apply: boolean) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      if (apply && preview) {
        const result = await applyReadingDeletion(ids, preview.token);
        if (active.current) onDeleted(result.deletedCount);
      } else {
        const result = await previewReadingDeletion(ids);
        if (active.current) setPreview(result);
      }
    } catch (cause) {
      setPreview(undefined);
      setError(
        cause instanceof Error ? cause.message : "Không thể xóa bài đọc.",
      );
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return (
    <section className="bulk-jlpt-review" aria-label="Xóa bài đọc đã chọn">
      <button
        type="button"
        className="grammar-lookup-action grammar-lookup-action--danger"
        disabled={pending || ids.length === 0}
        onClick={() => void submit(false)}
      >
        Xem trước xóa {ids.length} mục
      </button>
      {error && <p role="alert">{error}</p>}
      {preview && (
        <div>
          <h2>Xác nhận xóa bài đọc</h2>
          <ul>
            {preview.items.map((item) => (
              <li key={item.id}>
                {item.title} — {item.questionCount} câu hỏi, {item.resultCount}{" "}
                kết quả học tập
              </li>
            ))}
          </ul>
          <p>
            Sẽ xóa {preview.items.length} bài đọc và các dữ liệu phụ thuộc đã
            liệt kê. Không thể hoàn tác.
          </p>
          {preview.resultCount > 0 && (
            <p role="alert">
              Không thể xóa: có bài đọc đã có kết quả học tập. Hãy bỏ các mục có
              kết quả học tập khỏi lựa chọn.
            </p>
          )}
          <button
            type="button"
            className="grammar-lookup-action grammar-lookup-action--danger"
            disabled={pending || preview.resultCount > 0}
            onClick={() => void submit(true)}
          >
            Xác nhận xóa
          </button>
          <button
            type="button"
            disabled={pending}
            className="bulk-delete-cancel"
            onClick={() => setPreview(undefined)}
          >
            Hủy
          </button>
        </div>
      )}
    </section>
  );
}
