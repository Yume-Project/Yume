import { useId } from "react";
import { Link } from "react-router";
import type { GrammarExampleItem, GrammarListItem } from "@app/shared";
import type { GrammarListLocationState } from "../pages/GrammarListPage";

export default function GrammarPreview({
  grammar,
  listState,
  example,
  isLoading,
  error,
}: {
  grammar: GrammarListItem;
  listState: GrammarListLocationState;
  example?: GrammarExampleItem;
  isLoading: boolean;
  error?: string;
}) {
  const headingId = useId();
  const showTitle =
    grammar.title !== grammar.pattern && grammar.title !== grammar.meaning;

  return (
    <article className="grammar-lookup-preview" aria-labelledby={headingId}>
      <header className="grammar-lookup-preview-header">
        <div>
          <h2 id={headingId} lang="ja">
            {grammar.pattern}
          </h2>
          {showTitle && <p>{grammar.title}</p>}
          {grammar.jlpt && (
            <span className="grammar-lookup-level">N{grammar.jlpt}</span>
          )}
        </div>
        <Link
          to={`/grammar/${grammar.id}`}
          state={listState}
          className="grammar-lookup-detail"
        >
          Xem chi tiết <span aria-hidden="true">→</span>
        </Link>
      </header>
      <section className="grammar-lookup-example-section">
        <h3>Ví dụ</h3>
        {isLoading ? (
          <p className="grammar-note" role="status">
            Đang tải ví dụ...
          </p>
        ) : error ? (
          <p className="grammar-error" role="alert">
            {error}
          </p>
        ) : example ? (
          <figure className="grammar-lookup-example">
            <blockquote lang="ja">{example.japanese}</blockquote>
            <figcaption>{example.vietnamese}</figcaption>
          </figure>
        ) : (
          <p className="grammar-note">Chưa có ví dụ cho mẫu ngữ pháp này.</p>
        )}
      </section>
      <section className="grammar-lookup-meaning">
        <h3>Ý nghĩa</h3>
        <p>{grammar.meaning}</p>
      </section>
    </article>
  );
}
