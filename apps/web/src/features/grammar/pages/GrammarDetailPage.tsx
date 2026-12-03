import Navbar from "../../../components/Navbar";
import "./GrammarListPage.css";
import "./GrammarDetailPage.css";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import type { GrammarExampleItem, GrammarListItem } from "@app/shared";
import { useAuth } from "../../../contexts/auth-context";
import ConfirmDialog from "../../kanji/components/ConfirmDialog";
import {
  deleteGrammar,
  fetchGrammar,
  fetchGrammarExamples,
  GRAMMAR_NOT_FOUND,
} from "../api";
import type { GrammarListLocationState } from "./GrammarListPage";

function parseId(value: string | undefined) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// Public page: shows one grammar pattern (US-28) and, on request, its
// example sentences (US-29).
function GrammarDetailPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const navigate = useNavigate();
  const listState = useLocation().state as GrammarListLocationState | null;
  const id = parseId(useParams().id);

  const [grammar, setGrammar] = useState<GrammarListItem | null>(null);
  const [loadedId, setLoadedId] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState("");

  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  // Examples are loaded only when the user clicks "Xem ví dụ".
  const [examples, setExamples] = useState<GrammarExampleItem[] | null>(null);
  const [examplesFor, setExamplesFor] = useState<number | null>(null);
  const [isLoadingExamples, setIsLoadingExamples] = useState(false);
  const [examplesError, setExamplesError] = useState("");

  // Tracks the route's current grammar id so a stale async example response
  // that resolves after the user navigates away is discarded.
  const activeIdRef = useRef(id);

  // Reset example state during render when the route changes, so stale
  // errors and cached examples from a previous grammar do not leak into the
  // new page. React allows this pattern for resetting state on prop change.
  const [examplesOwnerId, setExamplesOwnerId] = useState(id);
  if (examplesOwnerId !== id) {
    setExamplesOwnerId(id);
    setPendingDeleteId(null);
    setExamples(null);
    setExamplesFor(null);
    setExamplesError("");
    setIsLoadingExamples(false);
  }

  useEffect(() => {
    activeIdRef.current = id;
  }, [id]);

  useEffect(() => {
    if (id === null) return;

    let cancelled = false;

    fetchGrammar(id)
      .then((result) => {
        if (cancelled) return;

        setGrammar(result.grammar);
        setErrorMessage("");
        setLoadedId(id);
      })
      .catch((error: unknown) => {
        if (cancelled) return;

        setGrammar(null);
        setErrorMessage(
          error instanceof Error ? error.message : "Không thể tải ngữ pháp.",
        );
        setLoadedId(id);
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  async function handleShowExamples() {
    if (id === null || isLoadingExamples) return;

    const requestId = id;
    setIsLoadingExamples(true);
    setExamplesError("");

    try {
      const result = await fetchGrammarExamples(id);
      if (activeIdRef.current !== requestId) return;
      setExamples(result.examples);
      setExamplesFor(id);
    } catch (error: unknown) {
      if (activeIdRef.current !== requestId) return;
      setExamplesError(
        error instanceof Error ? error.message : "Không thể tải ví dụ.",
      );
    } finally {
      if (activeIdRef.current === requestId) setIsLoadingExamples(false);
    }
  }

  async function confirmDelete() {
    if (!isAdmin || id === null || pendingDeleteId !== id || isDeleting) return;
    setIsDeleting(true);
    setDeleteError("");
    try {
      await deleteGrammar(id);
      if (activeIdRef.current !== id) return;
      void navigate("/grammar", {
        replace: true,
        state: { ...listState, successMessage: "Đã xóa ngữ pháp thành công." },
      });
    } catch (error: unknown) {
      if (activeIdRef.current === id) {
        setDeleteError(
          error instanceof Error
            ? error.message
            : "Không thể xóa dữ liệu ngữ pháp.",
        );
      }
    } finally {
      setIsDeleting(false);
    }
  }

  function backToList() {
    void navigate("/grammar", { state: listState });
  }

  const isLoading = id !== null && loadedId !== id;
  // Ignore examples that belong to a previously viewed grammar.
  const shownExamples = examplesFor === id ? examples : null;
  const pageError = id === null ? GRAMMAR_NOT_FOUND : errorMessage;

  return (
    <div className="grammar-layout grammar-study-layout">
      <Navbar />

      <main className="grammar-main grammar-study-main">
        <button type="button" className="grammar-back" onClick={backToList}>
          ← Quay lại danh sách
        </button>

        {isLoading ? (
          <p className="grammar-note" role="status">
            Đang tải ngữ pháp...
          </p>
        ) : pageError || !grammar ? (
          <p className="grammar-error" role="alert">
            {pageError || GRAMMAR_NOT_FOUND}
          </p>
        ) : (
          <article className="grammar-detail">
            <header className="grammar-detail-top">
              <div>
                {grammar.jlpt && (
                  <span className="grammar-jlpt grammar-detail-level">
                    N{grammar.jlpt}
                  </span>
                )}
                <h1 className="grammar-detail-pattern" lang="ja">
                  {grammar.pattern}
                </h1>
                <p className="grammar-detail-title">{grammar.title}</p>
              </div>
              {isAdmin && (
                <div
                  className="grammar-detail-actions"
                  role="group"
                  aria-label="Quản lý ngữ pháp"
                >
                  <Link
                    to={`/admin/grammar/${grammar.id}/edit`}
                    state={listState}
                    className="grammar-lookup-action"
                  >
                    Sửa ngữ pháp
                  </Link>
                  <button
                    type="button"
                    className="grammar-lookup-action grammar-lookup-action--danger"
                    onClick={() => {
                      setPendingDeleteId(grammar.id);
                      setDeleteError("");
                    }}
                  >
                    Xóa ngữ pháp
                  </button>
                </div>
              )}
            </header>

            <section
              className="grammar-detail-meaning"
              aria-labelledby="grammar-meaning-title"
            >
              <h2 id="grammar-meaning-title">Ý nghĩa</h2>
              <p>{grammar.meaning}</p>
            </section>

            <section
              className="grammar-examples"
              aria-labelledby="grammar-examples-title"
            >
              <div className="grammar-examples-header">
                <h2 id="grammar-examples-title">Ví dụ</h2>
                {shownExamples === null && (
                  <button
                    type="button"
                    className="grammar-examples-button"
                    onClick={() => void handleShowExamples()}
                    disabled={isLoadingExamples}
                  >
                    {isLoadingExamples ? "Đang tải ví dụ..." : "Xem ví dụ"}
                  </button>
                )}
              </div>

              {examplesError && (
                <p className="grammar-error" role="alert">
                  {examplesError}
                </p>
              )}

              {shownExamples !== null &&
                (shownExamples.length === 0 ? (
                  <p className="grammar-note" role="status">
                    Chưa có ví dụ cho ngữ pháp này
                  </p>
                ) : (
                  <ol className="grammar-example-list">
                    {shownExamples.map((example) => (
                      <li key={example.id}>
                        <p className="grammar-example-japanese" lang="ja">
                          {example.japanese}
                        </p>
                        <p className="grammar-example-vietnamese">
                          {example.vietnamese}
                        </p>
                      </li>
                    ))}
                  </ol>
                ))}
            </section>
          </article>
        )}
      </main>
      {isAdmin &&
        !isLoading &&
        !pageError &&
        grammar &&
        pendingDeleteId === grammar.id && (
          <ConfirmDialog
            title="Xóa ngữ pháp"
            confirmLabel="Xóa ngữ pháp"
            busyLabel="Đang xóa..."
            isBusy={isDeleting}
            errorMessage={deleteError}
            onConfirm={() => void confirmDelete()}
            onCancel={() => setPendingDeleteId(null)}
          >
            <p>
              Bạn có chắc chắn muốn xóa ngữ pháp{" "}
              <strong>{grammar.title}</strong> không?
            </p>
            <p>Các ví dụ thuộc ngữ pháp này cũng sẽ bị xóa.</p>
          </ConfirmDialog>
        )}
    </div>
  );
}

export default GrammarDetailPage;
