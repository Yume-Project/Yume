import type {
  FlashcardDeckListItem,
  FlashcardQualityFilter,
} from "@app/shared";
import type { ReactNode } from "react";
import { Link } from "react-router";

type FlashcardDeckListViewProps = {
  decks: FlashcardDeckListItem[] | null;
  keyword?: string;
  quality?: FlashcardQualityFilter;
  isLoading: boolean;
  errorMessage: string;
  onRetry: () => void;
  canStudy: boolean;
  showSharedDecks?: boolean;
  createOpen: boolean;
  onToggleCreate: () => void;
  createForm: ReactNode;
};

const qualityNote = {
  "incomplete-card": "thẻ thiếu nội dung",
  "duplicate-card": "nhóm thẻ có nội dung trùng nhau",
} as const;

function renderDeck(
  deck: FlashcardDeckListItem,
  canStudy: boolean,
  quality?: FlashcardQualityFilter,
) {
  return (
    <li key={deck.id} className="flashcard-deck-list-item">
      <h3>{deck.name}</h3>
      {deck.description && (
        <p className="flashcard-deck-description">{deck.description}</p>
      )}
      <p className="flashcard-deck-count">
        <span className="flashcard-deck-count-icon" aria-hidden="true" />
        {deck.cardCount} thẻ
      </p>
      {quality &&
        quality !== "empty-deck" &&
        deck.qualityIssueCount !== undefined && (
          <p className="flashcard-quality-note">
            {deck.qualityIssueCount} {qualityNote[quality]}
          </p>
        )}
      <div className="flashcard-deck-actions">
        {canStudy && (
          <Link
            to={`/flashcards/${deck.id}/learn`}
            className="flashcard-study-deck-link"
          >
            Bắt đầu học <span aria-hidden="true">→</span>
          </Link>
        )}
        <Link to={`/flashcards/${deck.id}`}>Xem bộ thẻ</Link>
      </div>
    </li>
  );
}

function FlashcardDeckListView({
  decks,
  keyword = "",
  quality,
  isLoading,
  errorMessage,
  onRetry,
  canStudy,
  showSharedDecks = true,
  createOpen,
  onToggleCreate,
  createForm,
}: FlashcardDeckListViewProps) {
  const search = keyword.toLocaleLowerCase("vi-VN");
  const matches = quality
    ? (decks ?? [])
    : (decks ?? []).filter(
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
      {showSharedDecks && (
        <section className="flashcard-deck-section">
          <header className="flashcard-deck-section-heading">
            <div>
              <h2>Bộ dùng chung</h2>
              <p>Các bộ flashcard được tạo sẵn cho mọi người học.</p>
            </div>
          </header>
          {isLoading ? (
            <p className="flashcard-note" role="status">
              Đang tải danh sách bộ flashcard...
            </p>
          ) : errorMessage ? (
            <div className="flashcard-error" role="alert">
              <p>{errorMessage}</p>
              <button type="button" onClick={onRetry}>
                Thử tải lại
              </button>
            </div>
          ) : sharedDecks.length > 0 ? (
            <ul className="flashcard-deck-list">
              {sharedDecks.map((deck) => renderDeck(deck, canStudy, quality))}
            </ul>
          ) : (
            <p className="flashcard-note" role="status">
              {quality
                ? "Không tìm thấy bộ dùng chung phù hợp với bộ lọc chất lượng."
                : search
                  ? "Không tìm thấy bộ flashcard mẫu phù hợp."
                  : "Chưa có bộ flashcard mẫu."}
            </p>
          )}
        </section>
      )}
      {!quality && (
        <section className="flashcard-deck-section">
          <header className="flashcard-deck-section-heading">
            <div>
              <h2>Bộ của tôi</h2>
              <p>Các bộ flashcard do bạn tạo và quản lý.</p>
            </div>
            <button
              type="button"
              className="flashcard-create-button"
              aria-expanded={createOpen}
              aria-controls="flashcard-deck-form"
              onClick={onToggleCreate}
            >
              {createOpen ? (
                "Ẩn biểu mẫu"
              ) : (
                <>
                  <span aria-hidden="true">＋</span> Tạo bộ flashcard
                </>
              )}
            </button>
          </header>
          <div id="flashcard-deck-form">{createForm}</div>
          {!showSharedDecks &&
            (isLoading ? (
              <p className="flashcard-note" role="status">
                Đang tải danh sách bộ flashcard...
              </p>
            ) : errorMessage ? (
              <div className="flashcard-error" role="alert">
                <p>{errorMessage}</p>
                <button type="button" onClick={onRetry}>
                  Thử tải lại
                </button>
              </div>
            ) : null)}
          {!isLoading &&
            !errorMessage &&
            (personalDecks.length > 0 ? (
              <ul className="flashcard-deck-list">
                {personalDecks.map((deck) => renderDeck(deck, canStudy))}
              </ul>
            ) : search ? (
              <p className="flashcard-note" role="status">
                Không tìm thấy bộ flashcard cá nhân phù hợp.
              </p>
            ) : (
              <p className="flashcard-note" role="status">
                Bạn chưa có bộ flashcard nào
              </p>
            ))}
        </section>
      )}
    </>
  );
}

export default FlashcardDeckListView;
