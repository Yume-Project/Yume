import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import ReadingPageShell from "../components/ReadingPageShell";
import { fetchReadingDetail } from "../api";

export default function ReadingDetailPage() {
  const passageId = Number(useParams().id);
  const validId = Number.isInteger(passageId) && passageId > 0;
  const query = useQuery({
    queryKey: ["reading-passage", passageId],
    queryFn: () => fetchReadingDetail(passageId),
    enabled: validId,
    retry: false,
  });
  const passage = query.data?.passage;

  return (
    <ReadingPageShell backTo="/reading">
      {!validId ? (
        <p className="reading-panel reading-message" role="alert">
          Mã bài đọc không hợp lệ.
        </p>
      ) : query.isPending ? (
        <p className="reading-panel reading-message" role="status">
          Đang tải nội dung bài đọc...
        </p>
      ) : query.isError ? (
        <section className="reading-panel reading-message" role="alert">
          <h1>Không thể tải bài đọc</h1>
          <p>{query.error.message}</p>
          <button
            type="button"
            className="reading-button"
            onClick={() => void query.refetch()}
          >
            Thử tải lại
          </button>
        </section>
      ) : (
        passage && (
          <article className="reading-panel reading-passage" key={passage.id}>
            <header className="reading-subpage-heading">
              <span className="reading-subpage-level">
                {passage.jlpt === null ? "Chưa phân cấp" : `N${passage.jlpt}`}
              </span>
              <h1 lang="ja">{passage.title}</h1>
            </header>

            <div className="reading-passage-text" lang="ja">
              {passage.content}
            </div>

            {passage.translation?.trim() ? (
              <details className="reading-translation">
                <summary>
                  <span className="reading-translation-show">
                    Hiện bản dịch
                  </span>
                  <span className="reading-translation-hide">Ẩn bản dịch</span>
                </summary>
                <div lang="vi">{passage.translation}</div>
              </details>
            ) : (
              <p className="reading-subpage-muted">
                Bản dịch tiếng Việt hiện chưa được cập nhật.
              </p>
            )}

            <Link
              to={`/reading/${passageId}/questions`}
              className="reading-button reading-button--primary reading-passage-action"
            >
              Làm bài đọc hiểu <span aria-hidden="true">→</span>
            </Link>
          </article>
        )
      )}
    </ReadingPageShell>
  );
}
