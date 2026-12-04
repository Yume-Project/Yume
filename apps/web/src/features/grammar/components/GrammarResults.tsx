import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { GrammarListItem } from "@app/shared";
import { fetchGrammarExamples } from "../api";
import type { GrammarListLocationState } from "../pages/GrammarListPage";
import GrammarCard from "./GrammarCard";
import GrammarPreview from "./GrammarPreview";

export default function GrammarResults({
  items,
  total,
  listState,
  onDelete,
  bulkSelection,
}: {
  items: [GrammarListItem, ...GrammarListItem[]];
  total: number;
  listState: GrammarListLocationState;
  bulkSelection?: { ids: ReadonlySet<number>; onToggle: (id: number) => void };
  onDelete?: (grammar: GrammarListItem) => void;
}) {
  const [selectedId, setSelectedId] = useState(listState.selectedId);
  const selected = items.find((item) => item.id === selectedId) ?? items[0];
  const examples = useQuery({
    queryKey: ["grammar-preview-examples", selected.id],
    queryFn: () => fetchGrammarExamples(selected.id),
    retry: false,
  });
  const sentences = examples.data?.examples;
  const example =
    listState.quality === "missing-example-translation"
      ? (sentences?.find(({ vietnamese }) => !vietnamese.trim()) ??
        sentences?.[0])
      : sentences?.[0];
  const preview = (
    <GrammarPreview
      grammar={selected}
      listState={{ ...listState, selectedId: selected.id }}
      example={example}
      isLoading={examples.isPending}
      error={examples.error?.message}
      onDelete={onDelete}
    />
  );

  return (
    <div className="grammar-lookup-results">
      <div className="grammar-lookup-list-pane">
        <h2 className="grammar-lookup-count">
          {total.toLocaleString("vi-VN")} kết quả
        </h2>
        <ul className="grammar-lookup-list">
          {items.map((item) => (
            <li key={item.id}>
              {bulkSelection && (
                <label className="bulk-jlpt-checkbox">
                  <input
                    type="checkbox"
                    aria-label={`Chọn mẫu ${item.pattern}`}
                    checked={bulkSelection.ids.has(item.id)}
                    onChange={() => bulkSelection.onToggle(item.id)}
                  />
                </label>
              )}
              <GrammarCard
                grammar={item}
                selected={selected.id === item.id}
                onSelect={() => setSelectedId(item.id)}
              />
              {item.id === selected.id && (
                <div className="grammar-lookup-mobile-preview">{preview}</div>
              )}
            </li>
          ))}
        </ul>
      </div>
      <div className="grammar-lookup-desktop-preview">{preview}</div>
    </div>
  );
}
