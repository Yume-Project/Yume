import type { FlashcardDeckListItem } from "@app/shared";
import { Link } from "react-router";

type FlashcardDeckListViewProps = {
  decks: FlashcardDeckListItem[] | null;
  keyword?: string;
  isLoading: boolean;
  errorMessage: string;
  onRetry: () => void;
  canStudy: boolean;
};

function renderDeck(deck: FlashcardDeckListItem, canStudy: boolean) {
  return (
    <li key={deck.id} className="flashcard-deck-list-item">
      <Link to={`/flashcards/${deck.id}`} className="flashcard-deck-card">
        <span className="flashcard-deck-card-heading">{deck.name}</span>
        {deck.visibility === "SHARED" && (
          <span className="flashcard-deck-visibility">Dùng chung</span>
        )}
        {deck.description && (
          <span className="flashcard-deck-description">{deck.description}</span>
        )}
        <span className="flashcard-deck-count">{deck.cardCount} thẻ</span>
        <span className="flashcard-deck-open">Mở bộ thẻ</span>
      </Link>
      {canStudy && (
        <Link
          to={`/flashcards/${deck.id}/learn`}
          className="flashcard-study-deck-link"
        >
          Bắt đầu học
        </Link>
      )}
    </li>
  );
}

function FlashcardDeckListView({
  decks,
  keyword = "",
  isLoading,
  errorMessage,
  onRetry,
  canStudy,
}: FlashcardDeckListViewProps) {
  if (isLoading) {
    return (
      <p className="flashcard-note" role="status">
        Đang tải danh sách bộ flashcard...
      </p>
    );
  }

  if (errorMessage) {
    return (
      <div className="flashcard-error" role="alert">
        <p>{errorMessage}</p>
        <button type="button" onClick={onRetry}>
          Thử tải lại
        </button>
      </div>
    );
  }

  if (!decks || decks.length === 0) {
    return (
      <section className="flashcard-empty">
        <p role="status">Bạn chưa có bộ flashcard nào</p>
        <Link to="#flashcard-deck-form" className="flashcard-deck-open">
          Tạo bộ flashcard
        </Link>
      </section>
    );
  }

  const search = keyword.toLocaleLowerCase("vi-VN");
  const matches = decks.filter(
    ({ name, description }) =>
      name.toLocaleLowerCase("vi-VN").includes(search) ||
      description?.toLocaleLowerCase("vi-VN").includes(search),
  );
  const sharedDecks = matches.filter((deck) => deck.visibility === "SHARED");
  const personalDecks = matches.filter(
    (deck) => deck.visibility === "PERSONAL",
  );

  return (
    <>
      <section className="flashcard-deck-section">
        <h2>Bộ flashcard mẫu</h2>
        {sharedDecks.length > 0 ? (
          <ul className="flashcard-deck-list">
            {sharedDecks.map((deck) => renderDeck(deck, canStudy))}
          </ul>
        ) : (
          <p className="flashcard-note" role="status">
            {search
              ? "Không tìm thấy bộ flashcard mẫu phù hợp."
              : "Chưa có bộ flashcard mẫu."}
          </p>
        )}
      </section>
      <section className="flashcard-deck-section">
        <h2>Bộ flashcard của tôi</h2>
        {personalDecks.length > 0 ? (
          <ul className="flashcard-deck-list">
            {personalDecks.map((deck) => renderDeck(deck, canStudy))}
          </ul>
        ) : search ? (
          <p className="flashcard-note" role="status">
            Không tìm thấy bộ flashcard cá nhân phù hợp.
          </p>
        ) : (
          <div className="flashcard-personal-empty">
            <p role="status">Bạn chưa có bộ flashcard nào</p>
            <Link to="#flashcard-deck-form" className="flashcard-deck-open">
              Tạo bộ flashcard
            </Link>
          </div>
        )}
      </section>
    </>
  );
}

export default FlashcardDeckListView;
