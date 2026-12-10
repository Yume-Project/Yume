import CatalogPagination from "../../../components/CatalogPagination";
import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router";
import type { KanjiDetail } from "@app/shared";
import Navbar from "../../../components/Navbar";
import { fetchKanjiDetail, KANJI_NOT_FOUND } from "../api";
import "./KanjiDetailPage.css";

type KanjiDetailLocationState = {
  page?: number;
};

const NOT_UPDATED = "Chưa cập nhật";

function getJlptLabel(jlpt: number | null) {
  return typeof jlpt === "number" &&
    Number.isInteger(jlpt) &&
    jlpt >= 1 &&
    jlpt <= 5
    ? `N${jlpt}`
    : NOT_UPDATED;
}

function KanjiDetailSkeleton() {
  return (
    <div
      className="kanji-detail-skeleton"
      role="status"
      aria-label="Đang tải chi tiết Kanji"
    >
      <div className="kanji-detail-skeleton-hero">
        <div className="kanji-skeleton kanji-skeleton-character" />
        <div className="kanji-detail-skeleton-facts">
          {[0, 1, 2].map((item) => (
            <div className="kanji-detail-skeleton-fact" key={item}>
              <div className="kanji-skeleton kanji-skeleton-label" />
              <div className="kanji-skeleton kanji-skeleton-value" />
            </div>
          ))}
        </div>
      </div>
      <div className="kanji-detail-skeleton-section">
        <div className="kanji-skeleton kanji-skeleton-heading" />
        {[0, 1, 2].map((item) => (
          <div className="kanji-skeleton kanji-skeleton-word" key={item} />
        ))}
      </div>
    </div>
  );
}

function KanjiFacts({ kanji }: { kanji: KanjiDetail }) {
  const facts = [
    {
      label: "Bộ thủ",
      value: kanji.radical ?? NOT_UPDATED,
      lang: kanji.radical ? "ja" : undefined,
    },
    { label: "Số nét", value: kanji.strokeCount ?? NOT_UPDATED },
    {
      label: "Cấp lớp",
      value: kanji.grade === null ? NOT_UPDATED : `Lớp ${kanji.grade}`,
    },
  ];

  return (
    <dl className="kanji-detail-facts">
      {facts.map((fact) => (
        <div className="kanji-detail-fact" key={fact.label}>
          <dt>{fact.label}</dt>
          <dd lang={fact.lang}>{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function KanjiWordCard({ word }: { word: KanjiDetail["words"][number] }) {
  const level = getJlptLabel(word.jlpt);
  return (
    <Link
      className="kanji-word-card"
      to={`/words/${word.id}`}
      aria-label={`Xem từ ${word.text} trong từ điển`}
    >
      <span className="kanji-word-main">
        <strong className="kanji-word-text" lang="ja">
          {word.text}
        </strong>
        <span
          className="kanji-word-readings"
          lang={word.readings.length > 0 ? "ja" : undefined}
        >
          {word.readings.length > 0 ? word.readings.join(" · ") : NOT_UPDATED}
        </span>
      </span>
      <span className="kanji-word-meaning">
        {word.meanings.length > 0 ? word.meanings.join(" · ") : NOT_UPDATED}
      </span>
      <span className="kanji-word-meta">
        {level !== NOT_UPDATED && (
          <span className="kanji-word-jlpt">{level}</span>
        )}
        <span className="kanji-word-arrow" aria-hidden="true">
          →
        </span>
      </span>
    </Link>
  );
}

function KanjiDetailPage() {
  const { id: idParam } = useParams();
  const id = Number(idParam);
  const isValidId = Number.isInteger(id) && id > 0;
  const location = useLocation();
  const locationState = location.state as KanjiDetailLocationState | null;
  const listPage =
    locationState?.page && locationState.page > 0 ? locationState.page : 1;
  const [kanji, setKanji] = useState<KanjiDetail | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const [pagination, setPagination] = useState({ id, page: 1 });
  const page = pagination.id === id ? pagination.page : 1;
  const [metadata, setMetadata] = useState({ total: 0, pageSize: 20 });
  const requestKey = `${id}:${page}:${retryCount}`;
  const isLoading = isValidId && loadedKey !== requestKey;
  const isNotFound = !isValidId || errorMessage === KANJI_NOT_FOUND;

  useEffect(() => {
    if (!isValidId) return;

    let cancelled = false;

    fetchKanjiDetail(id, page)
      .then(({ kanji: result, total, pageSize }) => {
        if (cancelled) return;
        const lastPage = Math.max(1, Math.ceil(total / pageSize));
        if (page > lastPage) {
          setPagination({ id, page: lastPage });
          return;
        }
        setMetadata({ total, pageSize });
        setKanji(result);
        setErrorMessage("");
        setLoadedKey(requestKey);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setKanji(null);
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Không thể tải chi tiết Kanji.",
        );
        setLoadedKey(requestKey);
      });

    return () => {
      cancelled = true;
    };
  }, [id, isValidId, page, requestKey]);

  return (
    <div className="kanji-detail-layout">
      <Navbar />

      <main className="kanji-detail-main">
        <Link
          to="/kanji"
          state={{ page: listPage }}
          className="kanji-detail-back"
        >
          <span aria-hidden="true">←</span>
          Quay lại danh sách Kanji
        </Link>

        {isLoading ? (
          <KanjiDetailSkeleton />
        ) : isNotFound ? (
          <section className="kanji-detail-state" role="alert">
            <h1>Kanji này không tồn tại</h1>
            <p>Hãy quay lại danh sách để chọn một chữ Kanji khác.</p>
            <Link
              to="/kanji"
              state={{ page: listPage }}
              className="kanji-detail-primary"
            >
              Về danh sách Kanji
            </Link>
          </section>
        ) : errorMessage ? (
          <section
            className="kanji-detail-state kanji-detail-error"
            role="alert"
          >
            <h1>Chưa thể tải chi tiết Kanji</h1>
            <p>{errorMessage}</p>
            <button
              type="button"
              className="kanji-detail-primary"
              onClick={() => setRetryCount((count) => count + 1)}
            >
              Thử tải lại
            </button>
          </section>
        ) : kanji ? (
          <>
            <section
              className="kanji-detail-hero"
              aria-labelledby="kanji-title"
            >
              <header className="kanji-detail-header">
                <h1
                  id="kanji-title"
                  className="kanji-detail-character"
                  lang="ja"
                >
                  {kanji.character}
                </h1>
                <span className="kanji-detail-level">
                  JLPT {getJlptLabel(kanji.jlpt)}
                </span>
              </header>
              <KanjiFacts kanji={kanji} />
            </section>

            <section
              className="kanji-detail-words"
              aria-labelledby="kanji-words-title"
            >
              <h2 id="kanji-words-title">Từ vựng liên quan</h2>
              {kanji.words.length === 0 ? (
                <p className="kanji-detail-empty" role="status">
                  Chưa có từ vựng liên quan đến Kanji này.
                </p>
              ) : (
                <ul className="kanji-detail-word-list">
                  {kanji.words.map((word) => (
                    <li key={word.id}>
                      <KanjiWordCard word={word} />
                    </li>
                  ))}
                </ul>
              )}
              <CatalogPagination
                page={page}
                total={metadata.total}
                pageSize={metadata.pageSize}
                label="Phân trang từ vựng liên quan"
                onPage={(next) => setPagination({ id, page: next })}
              />
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}

export default KanjiDetailPage;
