import { useEffect, useRef, useState } from "react";
import type { WordBulkDeletePreview } from "@app/shared";
import { previewWordDeletion, applyWordDeletion } from "../api";

export default function WordBulkDelete({
  ids,
  onDeleted,
}: {
  ids: number[];
  onDeleted: (count: number) => void;
}) {
  const [preview, setPreview] = useState<WordBulkDeletePreview>();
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
        const result = await applyWordDeletion(ids, preview.token);
        if (active.current) onDeleted(result.deletedCount);
      } else {
        const result = await previewWordDeletion(ids);
        if (active.current) setPreview(result);
      }
    } catch (cause) {
      setPreview(undefined);
      setError(
        cause instanceof Error ? cause.message : "Không thể xóa từ vựng.",
      );
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return (
    <section className="bulk-jlpt-review" aria-label="Xóa từ vựng đã chọn">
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
          <h2>Xác nhận xóa từ vựng</h2>
          <ul>
            {preview.items.map((item) => (
              <li key={item.id}>
                {item.text} — {item.readingCount} cách đọc, {item.senseCount}{" "}
                nghĩa, {item.glossCount} bản dịch, {item.linkCount} liên kết
                Kanji, {item.favoriteCount} lượt yêu thích
              </li>
            ))}
          </ul>
          <p>
            Sẽ xóa {preview.items.length} từ vựng và các dữ liệu phụ thuộc đã
            liệt kê. Không thể hoàn tác.
          </p>
          {preview.favoriteCount > 0 && (
            <p role="alert">
              Không thể xóa: có từ vựng đang được người học yêu thích. Hãy bỏ
              các mục có lượt yêu thích khỏi lựa chọn.
            </p>
          )}
          <button
            type="button"
            className="grammar-lookup-action grammar-lookup-action--danger"
            disabled={pending || preview.favoriteCount > 0}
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
