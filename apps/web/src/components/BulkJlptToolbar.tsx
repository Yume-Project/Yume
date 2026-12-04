type Props = {
  count: number;
  pageCount: number;
  target: string;
  onSelectPage: (checked: boolean) => void;
  onClear: () => void;
  onTarget: (value: string) => void;
  onReview: () => void;
};

export default function BulkJlptToolbar({
  count,
  pageCount,
  target,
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
          <select
            aria-label="Cấp độ JLPT mới"
            value={target}
            onChange={(event) => onTarget(event.target.value)}
          >
            <option value="">Chọn cấp độ JLPT</option>
            {[5, 4, 3, 2, 1].map((level) => (
              <option key={level} value={level}>
                N{level}
              </option>
            ))}
            <option value="none">Chưa phân cấp JLPT</option>
          </select>
          <button
            type="button"
            className="bulk-jlpt-action bulk-jlpt-action--primary"
            disabled={!target}
            onClick={onReview}
          >
            Cập nhật JLPT
          </button>
        </>
      )}
    </div>
  );
}
