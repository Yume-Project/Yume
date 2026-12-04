import type { ReactNode } from "react";

const jlptOptions = [5, 4, 3, 2, 1].map((value) => ({
  value,
  label: `N${value}`,
}));

type Props = {
  count: number;
  pageCount: number;
  target: string;
  fieldLabel?: string;
  emptyLabel?: string;
  options?: readonly { value: number; label: string }[];
  fieldPicker?: ReactNode;
  onSelectPage: (checked: boolean) => void;
  onClear: () => void;
  onTarget: (value: string) => void;
  onReview: () => void;
};

export default function BulkJlptToolbar({
  count,
  pageCount,
  target,
  fieldLabel = "JLPT",
  emptyLabel = "Chưa phân cấp JLPT",
  options = jlptOptions,
  fieldPicker,
  onSelectPage,
  onClear,
  onTarget,
  onReview,
}: Props) {
  return (
    <div
      className="bulk-jlpt-toolbar"
      role="group"
      aria-label="Cập nhật hàng loạt"
    >
      <label>
        <input
          type="checkbox"
          checked={count === pageCount}
          onChange={(event) => onSelectPage(event.currentTarget.checked)}
        />
        Chọn tất cả trên trang
      </label>
      {count > 0 && (
        <>
          <span role="status">Đã chọn {count} mục</span>
          <button type="button" className="bulk-jlpt-action" onClick={onClear}>
            Bỏ chọn
          </button>
          {fieldPicker}
          <select
            aria-label={
              fieldLabel === "JLPT" ? "Cấp độ JLPT mới" : `${fieldLabel} mới`
            }
            value={target}
            onChange={(event) => onTarget(event.target.value)}
          >
            <option value="">Chọn giá trị mới</option>
            {options.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
            <option value="none">{emptyLabel}</option>
          </select>
          <button
            type="button"
            className="bulk-jlpt-action bulk-jlpt-action--primary"
            disabled={!target}
            onClick={onReview}
          >
            Cập nhật {fieldLabel}
          </button>
        </>
      )}
    </div>
  );
}
