import { useEffect, useRef, useState } from "react";
import type { KanjiBulkDeletePreview } from "@app/shared";
import { previewKanjiDeletion, applyKanjiDeletion } from "../api";

export default function KanjiBulkDelete({
  ids,
  onDeleted,
}: {
  ids: number[];
  onDeleted: (count: number) => void;
}) {
  const [preview, setPreview] = useState<KanjiBulkDeletePreview>();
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
        const result = await applyKanjiDeletion(ids, preview.token);
        if (active.current) onDeleted(result.deletedCount);
      } else {
        const result = await previewKanjiDeletion(ids);
        if (active.current) setPreview(result);
      }
    } catch (cause) {
      setPreview(undefined);
      setError(cause instanceof Error ? cause.message : "Không thể xóa Kanji.");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return (
    <section className="bulk-jlpt-review" aria-label="Xóa Kanji đã chọn">
      <button
        type="button"
        className="kanji-button-danger"
        disabled={pending || ids.length === 0}
        onClick={() => void submit(false)}
      >
        Xem trước xóa {ids.length} mục
      </button>
      {error && <p role="alert">{error}</p>}
      {preview && (
        <div>
          <h2>Xác nhận xóa Kanji</h2>
          <ul>
            {preview.items.map((item) => (
              <li key={item.id}>
                {item.character} — {item.linkCount} liên kết từ vựng
              </li>
            ))}
          </ul>
          <p>
            Sẽ xóa {preview.items.length} mục và {preview.linkCount} liên kết từ
            vựng. Các từ vựng vẫn được giữ lại. Không thể hoàn tác.
          </p>
          <button
            type="button"
            className="kanji-button-danger"
            disabled={pending}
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
