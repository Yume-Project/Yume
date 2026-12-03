import type { GrammarListItem } from "@app/shared";

export default function GrammarCard({
  grammar,
  selected,
  onSelect,
}: {
  grammar: GrammarListItem;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className="grammar-lookup-row"
      aria-pressed={selected}
      onClick={onSelect}
    >
      <span className="grammar-lookup-row-copy">
        <strong lang="ja">{grammar.pattern}</strong>
        <span>{grammar.meaning}</span>
      </span>
      {grammar.jlpt && (
        <span className="grammar-lookup-level">N{grammar.jlpt}</span>
      )}
      <span className="grammar-lookup-chevron" aria-hidden="true">
        ›
      </span>
    </button>
  );
}
