import { useEffect, useRef, useState } from "react";
import type { SharedDeckDeletePreview } from "@app/shared";
import { previewSharedDeckDeletion, applySharedDeckDeletion } from "../api";

export default function SharedDeckBulkDelete({
  ids,
  onDeleted,
}: {
  ids: number[];
  onDeleted: (count: number) => void;
}) {
  const [preview, setPreview] = useState<SharedDeckDeletePreview>();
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
        const result = await applySharedDeckDeletion(ids, preview.token);
        if (active.current) onDeleted(result.deletedCount);
      } else {
        const result = await previewSharedDeckDeletion(ids);
        if (active.current) setPreview(result);
      }
    } catch (cause) {
      setPreview(undefined);
      setError(
        cause instanceof Error ? cause.message : "Không thể xóa bộ dùng chung.",
      );
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return (
    <section
      className="bulk-jlpt-review"
      aria-label="Xóa bộ dùng chung đã chọn"
    >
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
          <h2>Xác nhận xóa bộ dùng chung</h2>
          <ul>
            {preview.items.map((item) => (
              <li key={item.id}>
                {item.name} — {item.cardCount} thẻ
              </li>
            ))}
          </ul>
          <p>
            Sẽ xóa {preview.items.length} mục và {preview.cardCount} thẻ. Các bộ
            cá nhân vẫn được giữ lại. Không thể hoàn tác.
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
