import { useId } from "react";
import { Link } from "react-router";
import type { KanjiDetailWord, KanjiListItem } from "@app/shared";

export type KanjiEditLocationState = {
  fromPage?: number;
};

export default function KanjiPreview({
  item,
  page,
  words,
  isLoading,
  error,
  onDelete,
}: {
  item: KanjiListItem;
  page: number;
  words: KanjiDetailWord[];
  isLoading: boolean;
  error: string | undefined;
  onDelete?: (item: KanjiListItem) => void;
}) {
  const headingId = useId();
  const path = `/kanji/${item.id}`;

  return (
    <article className="kanji-preview" aria-labelledby={headingId}>
      <header className="kanji-preview-header">
        <h2 id={headingId} lang="ja">
          {item.character}
        </h2>
        <div className="kanji-preview-heading">
          <Link to={path} state={{ page }} className="kanji-preview-link">
            Xem chi tiết <span aria-hidden="true">→</span>
          </Link>
          {item.jlpt !== null && (
            <span className="kanji-level">N{item.jlpt}</span>
          )}
        </div>
      </header>

      <dl className="kanji-preview-facts">
        <div>
          <dt>Bộ thủ</dt>
          <dd lang={item.radical ? "ja" : undefined}>
            {item.radical ?? "Chưa cập nhật"}
          </dd>
        </div>
        <div>
          <dt>Số nét</dt>
          <dd>
            {item.strokeCount === null
              ? "Chưa cập nhật"
              : `${item.strokeCount} nét`}
          </dd>
        </div>
      </dl>

      <h3>Từ vựng liên quan</h3>
      {isLoading ? (
        <p className="kanji-preview-message" role="status">
          Đang tải từ vựng...
        </p>
      ) : error ? (
        <p className="kanji-preview-message" role="alert">
          {error}
        </p>
      ) : words.length > 0 ? (
        <ul className="kanji-preview-words">
          {words.slice(0, 3).map((word) => (
            <li key={word.id}>
              <Link to={`/words/${word.id}`}>
                <strong lang="ja">{word.text}</strong>
                <span>
                  {word.readings[0] && (
                    <span lang="ja">{word.readings[0]}</span>
                  )}
                  <span>{word.meanings[0] ?? "Chưa cập nhật nghĩa"}</span>
                </span>
                <span aria-hidden="true">›</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="kanji-preview-message">Chưa có từ vựng liên quan.</p>
      )}

      {onDelete && (
        <div
          className="kanji-preview-actions"
          role="group"
          aria-label="Quản lý Kanji"
        >
          <Link
            to={`${path}/edit`}
            state={{ fromPage: page } satisfies KanjiEditLocationState}
            className="kanji-explorer-action"
          >
            Sửa Kanji
          </Link>
          <button
            type="button"
            className="kanji-explorer-action kanji-explorer-action--danger"
            onClick={() => onDelete(item)}
          >
            Xóa Kanji
          </button>
        </div>
      )}
    </article>
  );
}
