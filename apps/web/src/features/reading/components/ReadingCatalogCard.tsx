import { Link } from "react-router";
import type { ReadingListResponse } from "../api";

export default function ReadingCatalogCard({
  passage,
  onDelete,
  qualityNote,
  bulkSelection,
}: {
  passage: ReadingListResponse["passages"][number];
  bulkSelection?: { checked: boolean; onToggle: () => void };
  qualityNote?: string;
  onDelete?: () => void;
}) {
  return (
    <article className="reading-card">
      {bulkSelection && (
        <label className="bulk-jlpt-checkbox">
          <input
            type="checkbox"
            aria-label={`Chọn bài ${passage.title}`}
            checked={bulkSelection.checked}
            onChange={bulkSelection.onToggle}
          />
        </label>
      )}
      <header className="reading-card-top">
        <h2 lang="ja">{passage.title}</h2>
        <span className="reading-level">
          {passage.jlpt === null ? "Chưa phân cấp" : `N${passage.jlpt}`}
        </span>
      </header>

      {qualityNote && <p className="reading-quality-note">{qualityNote}</p>}

      {passage.excerpt && (
        <p className="reading-card-excerpt" lang="ja">
          {passage.excerpt}
        </p>
      )}

      <div className="reading-card-footer">
        <Link
          to={`/reading/${passage.id}`}
          className="reading-card-link"
          aria-label={`Đọc bài: ${passage.title}`}
        >
          Đọc bài <span aria-hidden="true">→</span>
        </Link>

        {onDelete && (
          <div
            className="reading-card-admin"
            role="group"
            aria-label="Quản lý bài đọc"
          >
            <Link
              to={`/reading/${passage.id}/edit`}
              className="reading-card-action"
              aria-label={`Sửa bài: ${passage.title}`}
            >
              Sửa bài
            </Link>
            <button
              type="button"
              className="reading-card-action reading-card-action--danger"
              onClick={onDelete}
              aria-label={`Xóa bài: ${passage.title}`}
            >
              Xóa bài
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
