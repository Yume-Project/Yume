import { Fragment, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { KanjiListItem } from "@app/shared";
import { fetchKanjiDetail } from "../api";
import KanjiPreview from "./KanjiPreview";

export default function KanjiExplorer({
  items,
  page,
  onDelete,
  bulkSelection,
}: {
  items: [KanjiListItem, ...KanjiListItem[]];
  page: number;
  bulkSelection?: { ids: ReadonlySet<number>; onToggle: (id: number) => void };
  onDelete?: (item: KanjiListItem) => void;
}) {
  const [selectedId, setSelectedId] = useState(items[0].id);
  const selectedIndex = items.findIndex((item) => item.id === selectedId);
  const selected = items[selectedIndex] ?? items[0];
  const mobileRowEnd = Math.min(
    Math.floor(Math.max(0, selectedIndex) / 2) * 2 + 1,
    items.length - 1,
  );
  const detail = useQuery({
    queryKey: ["kanji-preview", selected.id],
    queryFn: () => fetchKanjiDetail(selected.id),
    retry: false,
  });
  const preview = (
    <KanjiPreview
      item={selected}
      page={page}
      words={detail.data?.kanji.words ?? []}
      isLoading={detail.isPending}
      error={detail.error?.message}
      onDelete={onDelete}
    />
  );

  return (
    <>
      <ul className="kanji-grid">
        {items.map((item, index) => (
          <Fragment key={item.id}>
            <li>
              {bulkSelection && (
                <label className="bulk-jlpt-checkbox">
                  <input
                    type="checkbox"
                    aria-label={`Chọn chữ ${item.character}`}
                    checked={bulkSelection.ids.has(item.id)}
                    onChange={() => bulkSelection.onToggle(item.id)}
                  />
                </label>
              )}
              <button
                type="button"
                className="kanji-grid-card"
                aria-pressed={item.id === selected.id}
                onClick={() => setSelectedId(item.id)}
              >
                <strong lang="ja">{item.character}</strong>
                <span className="kanji-grid-metadata">
                  {item.jlpt !== null && (
                    <span className="kanji-level">N{item.jlpt}</span>
                  )}
                  {item.strokeCount !== null && (
                    <span>{item.strokeCount} nét</span>
                  )}
                </span>
              </button>
            </li>
            {index === mobileRowEnd && (
              <li className="kanji-preview-mobile">{preview}</li>
            )}
          </Fragment>
        ))}
      </ul>
      <div className="kanji-preview-desktop">{preview}</div>
    </>
  );
}
