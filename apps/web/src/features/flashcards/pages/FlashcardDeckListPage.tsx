import { useQuery } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { useAuth } from "../../../contexts/auth-context";
import Navbar from "../../../components/Navbar";
import CatalogSearch from "../../../components/CatalogSearch";
import { createFlashcardDeck, fetchFlashcardDecks } from "../api";
import FlashcardDeckListView from "../components/FlashcardDeckListView";
import "./FlashcardDeckListPage.css";
import { useRef, useState } from "react";

function FlashcardDeckListPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [formError, setFormError] = useState("");
  const searchInput = useRef<HTMLInputElement>(null);
  const [searchText, setSearchText] = useState("");
  const [keyword, setKeyword] = useState("");
  const query = useQuery({
    queryKey: ["flashcardDecks", user?.id],
    queryFn: fetchFlashcardDecks,
    enabled: user !== null,
    retry: false,
  });
  const createMutation = useMutation({
    mutationFn: createFlashcardDeck,
    onSuccess: ({ deck }) => {
      setName("");
      setDescription("");
      setFormError("");
      void queryClient.invalidateQueries({ queryKey: ["flashcardDecks"] });
      void navigate(`/flashcards/${deck.id}`);
    },
    onError: (error: Error) => setFormError(error.message),
  });

  const errorMessage = query.isError
    ? query.error instanceof Error
      ? query.error.message
      : "Không thể tải danh sách bộ flashcard."
    : "";

  return (
    <div className="flashcard-layout">
      <Navbar />
      <main className="flashcard-main">
        <header className="flashcard-page-header">
          <p className="flashcard-eyebrow">YUME · HỌC TẬP</p>
          <h1>Bộ flashcard</h1>
          <p className="flashcard-description">
            Khám phá bộ flashcard mẫu và các bộ thuộc tài khoản của bạn.
          </p>
        </header>
        <CatalogSearch
          inputRef={searchInput}
          label="Tìm kiếm bộ flashcard"
          placeholder="Tìm theo tên hoặc mô tả bộ thẻ"
          value={searchText}
          onChange={setSearchText}
          onClear={
            searchText || keyword
              ? () => {
                  setSearchText("");
                  setKeyword("");
                  searchInput.current?.focus();
                }
              : undefined
          }
          onSubmit={(event) => {
            event.preventDefault();
            setKeyword(searchText.trim());
          }}
        />
        <form
          id="flashcard-deck-form"
          className="flashcard-form flashcard-deck-form"
          onSubmit={(event) => {
            event.preventDefault();
            createMutation.mutate({ name, description });
          }}
        >
          <h2>Tạo bộ flashcard</h2>
          <label>
            Tên bộ thẻ
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={120}
            />
          </label>
          <label>
            Mô tả
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={500}
              rows={3}
            />
          </label>
          {formError && <p className="flashcard-form-error">{formError}</p>}
          <button
            type="submit"
            className="flashcard-create-button"
            disabled={createMutation.isPending}
          >
            {createMutation.isPending ? "Đang tạo..." : "Tạo bộ flashcard"}
          </button>
        </form>
        <FlashcardDeckListView
          decks={query.data?.decks ?? null}
          keyword={keyword}
          isLoading={query.isPending}
          errorMessage={errorMessage}
          onRetry={() => void query.refetch()}
          canStudy={user?.role === "USER"}
        />
      </main>
    </div>
  );
}

export default FlashcardDeckListPage;
