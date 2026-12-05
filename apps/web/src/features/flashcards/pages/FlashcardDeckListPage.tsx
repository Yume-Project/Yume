import SharedDeckDeletionCatalog from "../components/SharedDeckDeletionCatalog";
import {
  skipToken,
  useQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import {
  flashcardQualityFilterSchema,
  type FlashcardQualityFilter,
} from "@app/shared";
import { useNavigate } from "react-router";
import { useAuth } from "../../../contexts/auth-context";
import Navbar from "../../../components/Navbar";
import CatalogQualityFilter from "../../../components/CatalogQualityFilter";
import CatalogSearch from "../../../components/CatalogSearch";
import {
  createFlashcardDeck,
  fetchFlashcardDecks,
  fetchSharedDeckQuality,
} from "../api";
import FlashcardDeckListView from "../components/FlashcardDeckListView";
import "./FlashcardDeckListPage.css";
import { useRef, useState } from "react";

const qualityLabels = {
  "empty-deck": "Bộ chưa có thẻ",
  "incomplete-card": "Có thẻ thiếu nội dung",
  "duplicate-card": "Có thẻ trùng nội dung",
} satisfies Record<FlashcardQualityFilter, string>;

function FlashcardDeckListPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [formError, setFormError] = useState("");
  const searchInput = useRef<HTMLInputElement>(null);
  const [searchText, setSearchText] = useState("");
  const [keyword, setKeyword] = useState("");
  const [quality, setQuality] = useState<FlashcardQualityFilter>();
  const [page, setPage] = useState(1);
  const isAdmin = user?.role === "ADMIN";
  const activeQuality = isAdmin ? quality : undefined;
  const catalogQuery = useQuery({
    queryKey: ["flashcardDecks", user?.id],
    queryFn: fetchFlashcardDecks,
    enabled: user !== null && !activeQuality,
    retry: false,
  });
  const qualityQuery = useQuery({
    queryKey: ["flashcardDeckQuality", user?.id, activeQuality, keyword, page],
    queryFn: activeQuality
      ? () => fetchSharedDeckQuality(activeQuality, keyword, page)
      : skipToken,
    retry: false,
  });
  const query = activeQuality ? qualityQuery : catalogQuery;
  const qualityPage = qualityQuery.data;
  const totalPages = qualityPage
    ? Math.max(1, Math.ceil(qualityPage.total / qualityPage.pageSize))
    : 1;

  if (activeQuality && qualityPage && page > totalPages) {
    setPage(totalPages);
  }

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
    <div className="flashcard-layout flashcard-catalog-layout">
      <Navbar />
      <main className="flashcard-main flashcard-catalog">
        <header className="flashcard-page-header">
          <h1>Bộ flashcard</h1>
          <p className="flashcard-description">
            Học và ôn tập từ vựng, Kanji theo bộ thẻ.
          </p>
        </header>
        <CatalogSearch
          inputRef={searchInput}
          label="Tìm kiếm bộ flashcard"
          placeholder="Tìm theo tên hoặc mô tả bộ thẻ"
          value={searchText}
          maxLength={isAdmin ? 120 : undefined}
          onChange={setSearchText}
          onClear={
            searchText || keyword
              ? () => {
                  setSearchText("");
                  setKeyword("");
                  setPage(1);
                  searchInput.current?.focus();
                }
              : undefined
          }
          onSubmit={(event) => {
            event.preventDefault();
            setKeyword(searchText.trim());
            setPage(1);
          }}
        />
        {isAdmin && (
          <CatalogQualityFilter
            value={quality}
            options={flashcardQualityFilterSchema.options}
            labels={qualityLabels}
            allLabel="Tất cả bộ flashcard"
            onChange={(next) => {
              setQuality(next);
              setPage(1);
            }}
          />
        )}
        {isAdmin && (
          <SharedDeckDeletionCatalog
            key={`${user.id}:${searchText}:${keyword}:${activeQuality ?? ""}`}
            keyword={keyword}
            quality={activeQuality}
            decks={query.data?.decks ?? []}
          />
        )}
        <FlashcardDeckListView
          quality={activeQuality}
          decks={query.data?.decks ?? null}
          keyword={keyword}
          isLoading={
            query.isPending ||
            Boolean(activeQuality && page > totalPages && qualityPage)
          }
          errorMessage={errorMessage}
          onRetry={() => void query.refetch()}
          canStudy={user?.role === "USER"}
          showSharedDecks={!isAdmin}
          createOpen={createOpen}
          onToggleCreate={() => setCreateOpen((open) => !open)}
          createForm={
            <form
              hidden={!createOpen}
              className="flashcard-form flashcard-catalog-form"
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
          }
        />
        {!isAdmin &&
          activeQuality &&
          qualityPage &&
          page <= totalPages &&
          totalPages > 1 && (
            <nav
              className="flashcard-quality-pagination"
              aria-label="Phân trang bộ dùng chung"
            >
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                ← Trang trước
              </button>
              <span>
                Trang {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage(page + 1)}
              >
                Trang sau →
              </button>
            </nav>
          )}
      </main>
    </div>
  );
}

export default FlashcardDeckListPage;
