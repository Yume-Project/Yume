import { useId } from "react";
import { Link } from "react-router";
import type { WordLookup } from "@app/shared";

export default function WordPreview({ word }: { word: WordLookup }) {
  const headingId = useId();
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
          {word.kana && (
            <p className="word-lookup-reading" lang="ja">
              {word.kana}
            </p>
          )}
          {word.romaji && <p className="word-lookup-romaji">{word.romaji}</p>}
        </div>
        <Link to={`/words/${word.id}`} className="word-lookup-detail">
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
    </article>
  );
}
