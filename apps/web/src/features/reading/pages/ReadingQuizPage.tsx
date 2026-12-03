import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useAuth } from "../../../contexts/auth-context";
import ReadingPageShell from "../components/ReadingPageShell";
import {
  fetchReadingDetail,
  fetchReadingQuestions,
  submitReadingQuiz,
  type ReadingPassageDetail,
  type ReadingQuestion,
} from "../api";
export default function ReadingQuizPage() {
  const { id } = useParams<{ id: string }>();

  return <ReadingQuizContent key={id ?? "missing"} id={id} />;
}

function ReadingQuizContent({ id }: { id: string | undefined }) {
  const navigate = useNavigate();
  const { user, isLoading: isLoadingUser } = useAuth();
  const passageId = Number(id);
  const invalidId = !Number.isInteger(passageId) || passageId <= 0;

  const [passage, setPassage] = useState<ReadingPassageDetail | null>(null);
  const [questions, setQuestions] = useState<ReadingQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<number, number>>({});

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const startTimeRef = useRef<number | null>(null);

  useEffect(() => {
    if (invalidId) return;

    let isMounted = true;

    startTimeRef.current = Date.now();

    Promise.all([
      fetchReadingDetail(passageId),
      fetchReadingQuestions(passageId),
    ])
      .then(([passageResponse, questionsResponse]) => {
        if (!isMounted) return;

        setPassage(passageResponse.passage);
        setQuestions(questionsResponse.questions ?? []);
      })
      .catch((err: unknown) => {
        if (!isMounted) return;

        setError(
          err instanceof Error
            ? err.message
            : "Không thể tải câu hỏi đọc hiểu.",
        );
      })
      .finally(() => {
        if (isMounted) {
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [passageId, invalidId]);

  const totalQuestions = questions.length;
  const answeredCount = Object.keys(answers).length;

  const progress =
    totalQuestions > 0 ? (answeredCount / totalQuestions) * 100 : 0;

  function handleAnswerChange(questionId: number, optionIndex: number) {
    if (submitted || submitting) return;

    setAnswers((previous) => ({
      ...previous,
      [questionId]: optionIndex,
    }));

    setNotice("");
  }

  async function handleSubmit() {
    if (submitted || submitting) return;

    if (totalQuestions === 0) {
      setNotice("Bài đọc hiện chưa có câu hỏi.");
      return;
    }

    if (answeredCount !== totalQuestions) {
      setNotice("Vui lòng trả lời tất cả câu hỏi trước khi nộp bài.");
      return;
    }

    try {
      setSubmitting(true);
      setNotice("");

      const answersPayload = questions.map((question) => ({
        questionId: question.id,
        selectedOption: answers[question.id],
      }));

      const timeSpent = Math.max(
        0,
        Math.floor((Date.now() - (startTimeRef.current ?? Date.now())) / 1000),
      );

      const response = await submitReadingQuiz(
        passageId,
        timeSpent,
        answersPayload,
      );

      setSubmitted(true);
      void navigate(`/reading/results/${response.data.result.id}`);
    } catch (err: unknown) {
      setNotice(
        err instanceof Error
          ? err.message
          : "Không thể nộp bài. Vui lòng thử lại.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ReadingPageShell
      backTo={invalidId ? "/reading" : `/reading/${passageId}`}
      backLabel={invalidId ? "Quay lại danh sách" : "Quay lại bài đọc"}
    >
      {invalidId ? (
        <p className="reading-panel reading-message" role="alert">
          Mã bài đọc không hợp lệ.
        </p>
      ) : loading ? (
        <p className="reading-panel reading-message" role="status">
          Đang tải câu hỏi...
        </p>
      ) : error ? (
        <p className="reading-panel reading-message" role="alert">
          {error}
        </p>
      ) : (
        passage && (
          <>
            <header className="reading-subpage-heading reading-quiz-title">
              {passage.jlpt !== null && (
                <span className="reading-subpage-level">N{passage.jlpt}</span>
              )}
              <h1>Làm bài đọc hiểu</h1>
              <p lang="ja">{passage.title}</p>
            </header>
            {totalQuestions === 0 ? (
              <p className="reading-panel reading-message" role="status">
                Bài đọc hiện chưa có câu hỏi.
              </p>
            ) : (
              <form
                className="reading-quiz-flow"
                onSubmit={(event) => {
                  event.preventDefault();
                  void handleSubmit();
                }}
              >
                <div className="reading-panel reading-quiz-progress">
                  <div>
                    <label htmlFor="reading-progress">Tiến độ làm bài</label>
                    <strong>
                      {answeredCount}/{totalQuestions} câu
                    </strong>
                  </div>
                  <progress id="reading-progress" max={100} value={progress} />
                </div>

                {questions.map((question, index) => (
                  <fieldset
                    className="reading-panel reading-quiz-question"
                    key={question.id}
                    disabled={submitted || submitting}
                  >
                    <legend>Câu {index + 1}</legend>
                    <p lang="ja">{question.question}</p>
                    {question.options.map((option, optionIndex) => (
                      <label className="reading-quiz-option" key={optionIndex}>
                        <input
                          type="radio"
                          name={`question-${question.id}`}
                          value={optionIndex}
                          checked={answers[question.id] === optionIndex}
                          onChange={() =>
                            handleAnswerChange(question.id, optionIndex)
                          }
                        />
                        <span className="reading-option-letter">
                          {String.fromCharCode(65 + optionIndex)}
                        </span>
                        <span lang="ja">{option}</span>
                      </label>
                    ))}
                  </fieldset>
                ))}

                <div className="reading-panel reading-quiz-submit">
                  {!isLoadingUser && !user && (
                    <p className="reading-subpage-muted">
                      <Link to="/login">Đăng nhập</Link> để nộp bài và lưu kết
                      quả.
                    </p>
                  )}
                  {notice && (
                    <p role="alert" className="reading-subpage-error">
                      {notice}
                    </p>
                  )}
                  <button
                    type="submit"
                    className="reading-button reading-button--primary"
                    disabled={submitted || submitting}
                  >
                    {submitting
                      ? "Đang nộp bài..."
                      : submitted
                        ? "Đã nộp bài"
                        : "Nộp bài"}
                  </button>
                </div>
              </form>
            )}
          </>
        )
      )}
    </ReadingPageShell>
  );
}
