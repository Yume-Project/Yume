import { useEffect, useRef } from "react";
import type { GrammarListItem } from "@app/shared";

type Props = {
  items: GrammarListItem[];
  jlpt: number | null;
  pending: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: () => void;
  onReload: () => void;
};

function levelLabel(level: number | null) {
  return level === null ? "Chưa phân cấp JLPT" : `N${level}`;
}

export default function GrammarBulkReview({
  items,
  jlpt,
  pending,
  error,
  onCancel,
  onConfirm,
  onReload,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="grammar-bulk-dialog"
      aria-labelledby="grammar-bulk-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onCancel();
      }}
    >
      <h2 id="grammar-bulk-title">Xác nhận cập nhật JLPT</h2>
      <p>
        {items.length} mục sẽ được cập nhật thành{" "}
        <strong>{levelLabel(jlpt)}</strong>.
      </p>
      <ul>
        {items.map(({ id, pattern, jlpt: current }) => (
          <li key={id}>
            <span lang="ja">{pattern}</span> · {levelLabel(current)}
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="grammar-error">
          {error}
        </p>
      )}
      <div className="grammar-bulk-toolbar">
        <button
          type="button"
          autoFocus
          disabled={pending}
          className="grammar-lookup-action"
          onClick={onCancel}
        >
          Hủy
        </button>
        <button
          type="button"
          className="grammar-lookup-action grammar-lookup-action--primary"
          disabled={pending}
          onClick={error ? onReload : onConfirm}
        >
          {pending
            ? "Đang cập nhật..."
            : error
              ? "Tải lại danh sách"
              : "Xác nhận cập nhật"}
        </button>
      </div>
    </dialog>
  );
}
