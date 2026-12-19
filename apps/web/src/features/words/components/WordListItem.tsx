import type { WordLookup } from "@app/shared";

export default function WordListItem({
  word,
  selected,
  onSelect,
}: {
  word: WordLookup;
  selected: boolean;
  onSelect: () => void;
}) {
  const meaning = word.senses.flatMap((sense) => sense.meanings)[0];

  return (
    <button
      type="button"
      className="word-lookup-row"
      aria-pressed={selected}
      onClick={onSelect}
    >
      <span className="word-lookup-headword" lang="ja">
        {word.text}
      </span>
      <span className="word-lookup-summary">
        {word.kana && word.kana !== word.text && (
          <span lang="ja">{word.kana}</span>
        )}
        <span>{meaning ?? "Chưa cập nhật nghĩa"}</span>
      </span>
      <span className="word-lookup-chevron" aria-hidden="true">
        ›
      </span>
    </button>
  );
}
