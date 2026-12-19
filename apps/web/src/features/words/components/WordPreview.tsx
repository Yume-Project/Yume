import { useId } from "react";
import { Link, useLocation } from "react-router";
import type { WordLookup } from "@app/shared";

export default function WordPreview({
  word,
  onDelete,
}: {
  word: WordLookup;
  onDelete?: (word: WordLookup) => void;
}) {
  const headingId = useId();
  const location = useLocation();
  const partsOfSpeech = [
    ...new Set(word.senses.flatMap((sense) => sense.partOfSpeech)),
  ];
  const senses = word.senses.filter((sense) => sense.meanings.length > 0);

  return (
    <article className="word-lookup-preview" aria-labelledby={headingId}>
      <header className="word-lookup-preview-header">
        <div>
          <h2 id={headingId} lang="ja">
            {word.text}
          </h2>
          {word.kana && word.kana !== word.text && (
            <p className="word-lookup-reading" lang="ja">
              {word.kana}
            </p>
          )}
          {word.romaji && <p className="word-lookup-romaji">{word.romaji}</p>}
        </div>
        <Link
          to={`/words/${word.id}`}
          state={{ lookupSearch: location.search }}
          className="word-lookup-detail"
        >
          Xem chi tiết <span aria-hidden="true">→</span>
        </Link>
      </header>

      {partsOfSpeech.length > 0 && (
        <ul className="word-lookup-tags" aria-label="Từ loại">
          {partsOfSpeech.map((label) => (
            <li key={label}>{label}</li>
          ))}
        </ul>
      )}

      <h3>Nghĩa</h3>
      {senses.length > 0 ? (
        <ol className="word-lookup-senses">
          {senses.map((sense, index) => (
            <li key={`${sense.position}-${index}`}>
              {sense.meanings.join("; ")}
            </li>
          ))}
        </ol>
      ) : (
        <p className="word-lookup-romaji">Chưa cập nhật nghĩa.</p>
      )}

      {onDelete && (
        <div
          className="word-lookup-admin"
          role="group"
          aria-label="Quản lý từ vựng"
        >
          <Link
            to={`/words/${word.id}/edit`}
            className="word-lookup-admin-action"
            aria-label={`Sửa từ ${word.text}`}
          >
            Sửa từ
          </Link>
          <button
            type="button"
            className="word-lookup-admin-action word-lookup-admin-action--danger"
            onClick={() => onDelete(word)}
            aria-label={`Xóa từ ${word.text}`}
          >
            Xóa từ
          </button>
        </div>
      )}
    </article>
  );
}
