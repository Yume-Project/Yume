import { useEffect, useId, useRef } from "react";
import "./BulkJlpt.css";

type Props = {
  items: { id: number; label: string; jlpt: number | null }[];
  jlpt: number | null;
  fieldLabel?: string;
  formatValue?: (value: number | null) => string;
  pending: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: () => void;
  onReload: () => void;
};

function levelLabel(level: number | null) {
  return level === null ? "Chưa phân cấp JLPT" : `N${level}`;
}

export default function BulkJlptReview({
  items,
  jlpt,
  fieldLabel = "JLPT",
  formatValue = levelLabel,
  pending,
  error,
  onCancel,
  onConfirm,
  onReload,
}: Props) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="bulk-jlpt-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onCancel();
      }}
    >
      <h2 id={titleId}>Xác nhận cập nhật {fieldLabel}</h2>
      <p>
        {items.length} mục sẽ được cập nhật thành{" "}
        <strong>{formatValue(jlpt)}</strong>.
      </p>
      <ul>
        {items.map(({ id, label, jlpt: current }) => (
          <li key={id}>
            <span lang="ja">{label}</span> · {formatValue(current)}
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="bulk-jlpt-error">
          {error}
        </p>
      )}
      <div className="bulk-jlpt-toolbar">
        <button
          type="button"
          autoFocus
          disabled={pending}
          className="bulk-jlpt-action"
          onClick={onCancel}
        >
          Hủy
        </button>
        <button
          type="button"
          className="bulk-jlpt-action bulk-jlpt-action--primary"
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
