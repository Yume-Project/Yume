import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { useAuth } from "../../../contexts/auth-context";
import ReadingPageShell from "../components/ReadingPageShell";
import { fetchReadingResult } from "../api";

function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60)} phút ${seconds % 60} giây`;
}

export default function ReadingResultPage() {
  const { user, isLoading } = useAuth();
  const resultId = Number(useParams().resultId);
  const validId = Number.isInteger(resultId) && resultId > 0;
  const query = useQuery({
    queryKey: ["reading-result", user?.id, resultId],
    queryFn: () => fetchReadingResult(resultId),
    enabled: validId && !isLoading,
    retry: false,
    gcTime: 0,
  });
  const result = query.data?.data;

  return (
    <ReadingPageShell backTo="/reading">
      {!validId ? (
        <p className="reading-panel reading-message" role="alert">
          Mã kết quả không hợp lệ.
        </p>
      ) : query.isPending ? (
        <p className="reading-panel reading-message" role="status">
          Đang tải kết quả...
        </p>
      ) : query.isError ? (
        <p className="reading-panel reading-message" role="alert">
          {query.error.message}
        </p>
      ) : (
        result && (
          <div className="reading-result-flow">
            <section
              className="reading-panel reading-result-summary"
              aria-labelledby="reading-result-title"
            >
              <header className="reading-subpage-heading">
                <div>
                  <h1 id="reading-result-title">Kết quả bài đọc</h1>
                  <p lang="ja">{result.passage.title}</p>
                </div>
                <div className="reading-score">
                  <strong>{result.score.toFixed(2)}</strong> / 10 điểm
                </div>
              </header>
              <dl className="reading-result-stats">
                <div>
                  <dt>Số câu đúng</dt>
                  <dd>
                    {result.correctCount}/{result.totalCount}
                  </dd>
                </div>
                <div>
                  <dt>Tỷ lệ chính xác</dt>
                  <dd>
                    {result.totalCount
                      ? Math.round(
                          (result.correctCount / result.totalCount) * 100,
                        )
                      : 0}
                    %
                  </dd>
                </div>
                <div>
                  <dt>Thời gian làm bài</dt>
                  <dd>{formatTime(result.timeSpent)}</dd>
                </div>
              </dl>
              <p className="reading-subpage-muted">
                Nộp bài lúc {new Date(result.createdAt).toLocaleString("vi-VN")}
              </p>
            </section>

            <section
              className="reading-result-review"
              aria-labelledby="reading-review-title"
            >
              <h2 id="reading-review-title">Xem lại đáp án</h2>
              {result.details.map((detail, index) => (
                <article
                  className="reading-panel reading-result-question"
                  key={detail.id}
                >
                  <header>
                    <strong>Câu {index + 1}</strong>
                    <span
                      className={
                        detail.isCorrect
                          ? "reading-correct"
                          : "reading-incorrect"
                      }
                    >
                      {detail.isCorrect ? "Chính xác" : "Chưa chính xác"}
                    </span>
                  </header>
                  <h3 lang="ja">{detail.question.question}</h3>
                  <ul className="reading-result-options">
                    {detail.question.options.map((option, optionIndex) => {
                      const isSelected = detail.selectedOption === optionIndex;
                      const isCorrect =
                        detail.question.correctIndex === optionIndex;
                      return (
                        <li
                          key={optionIndex}
                          className={
                            isCorrect
                              ? "reading-answer-correct"
                              : isSelected
                                ? "reading-answer-incorrect"
                                : undefined
                          }
                        >
                          <span className="reading-option-letter">
                            {String.fromCharCode(65 + optionIndex)}
                          </span>
                          <span lang="ja">{option}</span>
                          {isCorrect && (
                            <strong>
                              {isSelected ? "Bạn đã chọn đúng" : "Đáp án đúng"}
                            </strong>
                          )}
                          {isSelected && !isCorrect && (
                            <strong>Bạn đã chọn</strong>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </article>
              ))}
            </section>

            <div className="reading-subpage-actions">
              <Link
                to={`/reading/${result.passage.id}`}
                className="reading-button"
              >
                Đọc lại bài
              </Link>
              <Link
                to={`/reading/${result.passage.id}/questions`}
                className="reading-button reading-button--primary"
              >
                Làm lại bài
              </Link>
            </div>
          </div>
        )
      )}
    </ReadingPageShell>
  );
}
