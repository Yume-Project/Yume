import CatalogPagination from "../../../components/CatalogPagination";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import Navbar from "../../../components/Navbar";
import { useAuth } from "../../../contexts/auth-context";
import {
  createFlashcard,
  deleteFlashcard,
  fetchFlashcardDeck,
  updateFlashcard,
} from "../api";
import "./FlashcardDeckListPage.css";
import "./FlashcardDeckPage.css";

function FlashcardDeckPage() {
  const { user } = useAuth();
  const { deckId: deckIdParam } = useParams();
  const deckId = Number(deckIdParam);
  const isValidDeckId = Number.isInteger(deckId) && deckId > 0;
  const queryClient = useQueryClient();
  const [pagination, setPagination] = useState({ deckId, page: 1 });
  const page = pagination.deckId === deckId ? pagination.page : 1;
  const setPage = (next: number) => {
    setEditingCardId(null);
    setFormError("");
    setPagination({ deckId, page: next });
  };
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [editingCardId, setEditingCardId] = useState<number | null>(null);
  const [editingFront, setEditingFront] = useState("");
  const [editingBack, setEditingBack] = useState("");
  const [formError, setFormError] = useState("");

  const query = useQuery({
    queryKey: ["flashcardDeck", user?.id, deckId, page],
    queryFn: () => fetchFlashcardDeck(deckId, page),
    enabled: user !== null && isValidDeckId,
    retry: false,
  });

  const refreshDeck = () => {
    void queryClient.invalidateQueries({
      queryKey: ["flashcardDeck", user?.id, deckId],
    });
    void queryClient.invalidateQueries({ queryKey: ["flashcardDecks"] });
  };

  const addMutation = useMutation({
    mutationFn: () => createFlashcard(deckId, { front, back }),
    onSuccess: () => {
      setFront("");
      setBack("");
      setFormError("");
      refreshDeck();
    },
    onError: (error: Error) => setFormError(error.message),
  });

  const updateMutation = useMutation({
    mutationFn: () =>
      updateFlashcard(deckId, editingCardId!, {
        front: editingFront,
        back: editingBack,
      }),
    onSuccess: () => {
      setEditingCardId(null);
      setFormError("");
      refreshDeck();
    },
    onError: (error: Error) => setFormError(error.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (cardId: number) => deleteFlashcard(deckId, cardId),
    onSuccess: refreshDeck,
    onError: (error: Error) => setFormError(error.message),
  });

  const lastPage = Math.max(
    1,
    Math.ceil((query.data?.total ?? 0) / (query.data?.pageSize ?? 50)),
  );
  if (query.data && page > lastPage) setPage(lastPage);
  const deck = query.data?.deck;
  const canEdit = deck?.visibility === "PERSONAL";

  return (
    <div className="flashcard-layout flashcard-detail-layout">
      <Navbar />
      <main className="flashcard-main flashcard-detail">
        <Link to="/flashcards" className="flashcard-back-link">
          ← Danh sách bộ flashcard
        </Link>
        {!isValidDeckId && (
          <div className="flashcard-error" role="alert">
            Không tìm thấy bộ flashcard.
          </div>
        )}
        {query.isPending && isValidDeckId && (
          <p className="flashcard-note" role="status">
            Đang tải bộ flashcard...
          </p>
        )}
        {query.isError && (
          <div className="flashcard-error" role="alert">
            {query.error instanceof Error
              ? query.error.message
              : "Không thể tải bộ flashcard."}
          </div>
        )}
        {deck && (
          <>
            <header className="flashcard-detail-header">
              <div>
                <p className="flashcard-detail-visibility">
                  {canEdit ? "Bộ của tôi" : "Bộ dùng chung"}
                </p>
                <h1>{deck.name}</h1>
                {deck.description && (
                  <p className="flashcard-description">{deck.description}</p>
                )}
              </div>
              {user?.role === "USER" && (
                <Link
                  to={`/flashcards/${deck.id}/learn`}
                  className="flashcard-create-button flashcard-study-start-link"
                >
                  Bắt đầu học <span aria-hidden="true">→</span>
                </Link>
              )}
            </header>
            {canEdit && (
              <details className="flashcard-detail-add">
                <summary>
                  <span aria-hidden="true">＋</span> Thêm flashcard
                </summary>
                <form
                  className="flashcard-form flashcard-detail-add-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    addMutation.mutate();
                  }}
                >
                  <label>
                    Mặt trước
                    <textarea
                      value={front}
                      onChange={(event) => setFront(event.target.value)}
                      required
                      rows={2}
                    />
                  </label>
                  <label>
                    Mặt sau
                    <textarea
                      value={back}
                      onChange={(event) => setBack(event.target.value)}
                      required
                      rows={3}
                    />
                  </label>
                  <button
                    type="submit"
                    className="flashcard-create-button"
                    disabled={addMutation.isPending}
                  >
                    {addMutation.isPending ? "Đang thêm..." : "Thêm flashcard"}
                  </button>
                </form>
              </details>
            )}
            {formError && (
              <p className="flashcard-form-error" role="alert">
                {formError}
              </p>
            )}
            <section className="flashcard-cards-section">
              <h2>
                Danh sách thẻ <span>{deck.cardCount} thẻ</span>
              </h2>
              {deck.cards.length === 0 ? (
                <p className="flashcard-note">Chưa có flashcard nào.</p>
              ) : (
                <ol className="flashcard-card-list">
                  {deck.cards.map((card) => (
                    <li key={card.id} className="flashcard-card-item">
                      {editingCardId === card.id ? (
                        <form
                          className="flashcard-form flashcard-detail-edit-form"
                          onSubmit={(event) => {
                            event.preventDefault();
                            updateMutation.mutate();
                          }}
                        >
                          <label>
                            Mặt trước
                            <textarea
                              value={editingFront}
                              onChange={(event) =>
                                setEditingFront(event.target.value)
                              }
                              required
                              rows={2}
                            />
                          </label>
                          <label>
                            Mặt sau
                            <textarea
                              value={editingBack}
                              onChange={(event) =>
                                setEditingBack(event.target.value)
                              }
                              required
                              rows={3}
                            />
                          </label>
                          <div className="flashcard-card-actions">
                            <button
                              type="submit"
                              className="flashcard-create-button"
                              disabled={updateMutation.isPending}
                            >
                              Lưu
                            </button>
                            <button
                              type="button"
                              className="flashcard-secondary-button"
                              onClick={() => setEditingCardId(null)}
                            >
                              Hủy
                            </button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <span className="flashcard-card-position">
                            {card.position}
                          </span>
                          <dl className="flashcard-card-faces">
                            <div>
                              <dt>Mặt trước</dt>
                              <dd>{card.front}</dd>
                            </div>
                            <div>
                              <dt>Mặt sau</dt>
                              <dd>{card.back}</dd>
                            </div>
                          </dl>
                          {canEdit && (
                            <div className="flashcard-card-actions">
                              <button
                                type="button"
                                className="flashcard-secondary-button"
                                onClick={() => {
                                  setEditingCardId(card.id);
                                  setEditingFront(card.front);
                                  setEditingBack(card.back);
                                  setFormError("");
                                }}
                              >
                                Chỉnh sửa
                              </button>
                              <button
                                type="button"
                                className="flashcard-danger-button"
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      "Bạn có chắc muốn xóa flashcard này?",
                                    )
                                  ) {
                                    deleteMutation.mutate(card.id);
                                  }
                                }}
                                disabled={deleteMutation.isPending}
                              >
                                Xóa
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </li>
                  ))}
                </ol>
              )}
              {query.data && (
                <CatalogPagination
                  page={page}
                  total={query.data.total}
                  pageSize={query.data.pageSize}
                  label="Phân trang thẻ"
                  onPage={setPage}
                />
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}

export default FlashcardDeckPage;
