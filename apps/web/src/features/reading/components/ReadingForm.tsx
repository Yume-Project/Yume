import { useState, type FormEvent } from "react";
import type { ReadingInput } from "@app/shared";

type QuestionType = NonNullable<ReadingInput["questions"]>[number];

type Props = {
  initialValues?: ReadingInput;
  submitLabel: string;
  submittingLabel: string;
  onSubmit: (data: ReadingInput) => Promise<void>;
  onCancel: () => void;
};

export default function ReadingForm({
  initialValues,
  submitLabel,
  submittingLabel,
  onSubmit,
  onCancel,
}: Props) {
  const [title, setTitle] = useState(initialValues?.title || "");
  const [content, setContent] = useState(initialValues?.content || "");
  const [translation, setTranslation] = useState(
    initialValues?.translation || "",
  );
  const [jlpt, setJlpt] = useState(initialValues?.jlpt?.toString() || "");
  const [questions, setQuestions] = useState<QuestionType[]>(
    initialValues?.questions || [],
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  const addQuestion = () => {
    setQuestions([
      ...questions,
      {
        question: "",
        options: ["", "", "", ""],
        correctIndex: 0,
        position: questions.length + 1,
      },
    ]);
  };

  const removeQuestion = (index: number) => {
    setQuestions(questions.filter((_, i) => i !== index));
  };

  const updateQuestionText = (index: number, value: string) => {
    setQuestions((current) =>
      current.map((question, i) =>
        i === index ? { ...question, question: value } : question,
      ),
    );
  };

  const updateOption = (qIndex: number, oIndex: number, value: string) => {
    setQuestions((current) =>
      current.map((question, i) =>
        i === qIndex
          ? {
              ...question,
              options: question.options.map((option, j) =>
                j === oIndex ? value : option,
              ),
            }
          : question,
      ),
    );
  };

  const setCorrectAnswer = (qIndex: number, oIndex: number) => {
    setQuestions((current) =>
      current.map((question, i) =>
        i === qIndex ? { ...question, correctIndex: oIndex } : question,
      ),
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError("");

    try {
      await onSubmit({
        title: title.trim(),
        content: content.trim(),
        translation: translation.trim() || null,
        jlpt: jlpt ? Number(jlpt) : null,
        questions: questions.map((q, i) => ({ ...q, position: i + 1 })),
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Đã có lỗi xảy ra.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="reading-editor">
      {error && (
        <p className="reading-panel reading-subpage-error" role="alert">
          {error}
        </p>
      )}

      <section
        className="reading-panel reading-editor-section"
        aria-labelledby="reading-content-title"
      >
        <h2 id="reading-content-title">Nội dung bài đọc</h2>
        <div className="reading-editor-fields">
          <label>
            Tiêu đề *
            <input
              type="text"
              lang="ja"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </label>
          <label>
            Cấp độ JLPT
            <select value={jlpt} onChange={(e) => setJlpt(e.target.value)}>
              <option value="">Chưa phân cấp</option>
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  N{n}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label>
          Nội dung tiếng Nhật *
          <textarea
            lang="ja"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            required
            rows={5}
          />
        </label>

        <label>
          Bản dịch tiếng Việt
          <textarea
            value={translation}
            onChange={(e) => setTranslation(e.target.value)}
            rows={4}
          />
        </label>
      </section>

      <section
        className="reading-panel reading-editor-section"
        aria-labelledby="reading-questions-title"
      >
        <div className="reading-editor-section-heading">
          <h2 id="reading-questions-title">Câu hỏi đọc hiểu</h2>
          <button
            type="button"
            className="reading-button"
            onClick={addQuestion}
          >
            + Thêm câu hỏi
          </button>
        </div>
        {questions.length === 0 && (
          <p className="reading-subpage-muted">Chưa có câu hỏi.</p>
        )}
        {questions.map((question, questionIndex) => (
          <fieldset key={questionIndex} className="reading-editor-question">
            <legend>Câu {questionIndex + 1}</legend>
            <button
              type="button"
              className="reading-button reading-button--danger"
              onClick={() => removeQuestion(questionIndex)}
            >
              Xóa câu hỏi
            </button>
            <label>
              Nội dung câu hỏi *
              <input
                type="text"
                lang="ja"
                value={question.question}
                onChange={(event) =>
                  updateQuestionText(questionIndex, event.target.value)
                }
                required
              />
            </label>
            {question.options.map((option, optionIndex) => (
              <div key={optionIndex} className="reading-editor-option">
                <label>
                  Đáp án {String.fromCharCode(65 + optionIndex)} *
                  <input
                    type="text"
                    lang="ja"
                    value={option}
                    onChange={(event) =>
                      updateOption(
                        questionIndex,
                        optionIndex,
                        event.target.value,
                      )
                    }
                    required
                  />
                </label>
                <label className="reading-editor-correct">
                  <input
                    type="radio"
                    name={`correct-${questionIndex}`}
                    checked={question.correctIndex === optionIndex}
                    onChange={() =>
                      setCorrectAnswer(questionIndex, optionIndex)
                    }
                  />
                  Đáp án đúng
                </label>
              </div>
            ))}
          </fieldset>
        ))}
      </section>

      <div className="reading-subpage-actions">
        <button
          type="button"
          className="reading-button"
          onClick={onCancel}
          disabled={isSubmitting}
        >
          Hủy
        </button>
        <button
          type="submit"
          className="reading-button reading-button--primary"
          disabled={isSubmitting}
        >
          {isSubmitting ? submittingLabel : submitLabel}
        </button>
      </div>
    </form>
  );
}
