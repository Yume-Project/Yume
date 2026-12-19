import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { invertWordJlpt, type WordLookup } from "@app/shared";
import Navbar from "../../../components/Navbar";
import { useAuth } from "../../../contexts/auth-context";
import ConfirmDialog from "../../kanji/components/ConfirmDialog";
import { deleteWord, fetchWord } from "../api";
import "./WordsPage.css";
import "../../../components/Editorial.css";
import "./EditorialWords.css";

const NOT_FOUND_MESSAGE = "Không tìm thấy từ vựng phù hợp";
const NOT_UPDATED_MESSAGE = "Chưa cập nhật thông tin";

function getJlptLabel(jlpt: number | null) {
  if (
    typeof jlpt !== "number" ||
    !Number.isInteger(jlpt) ||
    jlpt < 1 ||
    jlpt > 5
  ) {
    return NOT_UPDATED_MESSAGE;
  }
  return `N${invertWordJlpt(jlpt)}`;
}

function WordDetailPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const savedSearch = (location.state as { lookupSearch?: unknown } | null)
    ?.lookupSearch;
  const backTo =
    typeof savedSearch === "string" && savedSearch.startsWith("?")
      ? `/words${savedSearch}`
      : "/words";
  const { id: idParam } = useParams();
  const id = Number(idParam);
  const isValidId = Number.isInteger(id) && id > 0;

  const [word, setWord] = useState<WordLookup | null>(null);
  const [loadedId, setLoadedId] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState("");

  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const isLoading = isValidId && loadedId !== id;

  useEffect(() => {
    if (!isValidId) return;

    let cancelled = false;

    fetchWord(id)
      .then((result) => {
        if (cancelled) return;
        setWord(result.word);
        setErrorMessage("");
        setLoadedId(id);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setWord(null);
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Không thể tải thông tin từ vựng.",
        );
        setLoadedId(id);
      });

    return () => {
      cancelled = true;
    };
  }, [id, isValidId]);

  async function handleDelete() {
    if (!word || word.id !== pendingDeleteId || isDeleting) return;
    setIsDeleting(true);
    setDeleteError("");
    try {
      await deleteWord(word.id);
      void navigate("/words", { replace: true });
    } catch (error: unknown) {
      setDeleteError(
        error instanceof Error ? error.message : "Không thể xóa từ vựng.",
      );
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="words-layout words-detail-layout">
      <Navbar />
      <main className="words-main words-detail-main">
        <Link to={backTo} className="words-back-link">
          <span aria-hidden="true">←</span> Quay lại tra cứu
        </Link>

        {isLoading ? (
          <div className="words-state words-detail-state" role="status">
            <span className="words-spinner" aria-hidden="true" />
            Đang tải chi tiết từ vựng...
          </div>
        ) : !isValidId ? (
          <div className="words-state words-error" role="alert">
            {NOT_FOUND_MESSAGE}
          </div>
        ) : errorMessage ? (
          <div className="words-state words-error" role="alert">
            {errorMessage === NOT_FOUND_MESSAGE
              ? NOT_FOUND_MESSAGE
              : errorMessage}
          </div>
        ) : word ? (
          <article className="word-detail-card">
            <header className="word-detail-header">
              <div>
                <h1 className="word-detail-title" lang="ja">
                  {word.text}
                </h1>
                <p
                  className="word-detail-reading"
                  lang={word.kana ? "ja" : undefined}
                >
                  {word.kana === word.text
                    ? ""
                    : (word.kana ?? NOT_UPDATED_MESSAGE)}
                </p>
                <p className="word-detail-romaji">
                  {word.romaji ?? NOT_UPDATED_MESSAGE}
                </p>
                <div className="word-detail-jlpt">
                  <span>Cấp độ JLPT</span>
                  <strong>{getJlptLabel(word.jlpt)}</strong>
                </div>
              </div>
              {user?.role === "ADMIN" && (
                <div
                  className="word-detail-actions"
                  role="group"
                  aria-label="Quản lý từ vựng"
                >
                  <Link to={`/words/${word.id}/edit`}>Sửa từ</Link>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingDeleteId(word.id);
                      setDeleteError("");
                    }}
                  >
                    Xóa từ
                  </button>
                </div>
              )}
            </header>

            <section
              className="word-detail-senses"
              aria-labelledby="word-meanings"
            >
              <h2 id="word-meanings">Từ loại và nghĩa</h2>

              {word.senses.length === 0 ? (
                <p className="word-detail-missing">{NOT_UPDATED_MESSAGE}</p>
              ) : (
                <ol className="word-sense-list">
                  {word.senses.map((sense, senseIndex) => (
                    <li
                      key={`${sense.position}-${senseIndex}`}
                      className="word-sense"
                    >
                      <div className="word-sense-meta">
                        <span className="word-sense-position">
                          Nghĩa {sense.position}
                        </span>
                        {sense.partOfSpeech.length > 0 ? (
                          <div className="word-pos-list">
                            {sense.partOfSpeech.map(
                              (partOfSpeech, posIndex) => (
                                <span
                                  className="word-pos-tag"
                                  key={`${partOfSpeech}-${posIndex}`}
                                >
                                  {partOfSpeech}
                                </span>
                              ),
                            )}
                          </div>
                        ) : (
                          <span className="word-detail-missing">
                            {NOT_UPDATED_MESSAGE}
                          </span>
                        )}
                      </div>

                      {sense.meanings.length > 0 ? (
                        <ul className="word-meaning-list">
                          {sense.meanings.map((meaning, meaningIndex) => (
                            <li key={`${meaning}-${meaningIndex}`}>
                              {meaning}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="word-detail-missing">
                          {NOT_UPDATED_MESSAGE}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </article>
        ) : (
          <div className="words-state words-error" role="alert">
            {NOT_FOUND_MESSAGE}
          </div>
        )}
      </main>
      {!isLoading &&
        user?.role === "ADMIN" &&
        word &&
        pendingDeleteId === word.id &&
        id === word.id && (
          <ConfirmDialog
            title="Xóa từ vựng"
            confirmLabel="Xóa"
            busyLabel="Đang xóa..."
            isBusy={isDeleting}
            errorMessage={deleteError}
            onConfirm={handleDelete}
            onCancel={() => setPendingDeleteId(null)}
          >
            Bạn có chắc chắn muốn xóa từ vựng <strong>{word.text}</strong>{" "}
            không? Hành động này không thể hoàn tác.
          </ConfirmDialog>
        )}
    </div>
  );
}

export default WordDetailPage;
