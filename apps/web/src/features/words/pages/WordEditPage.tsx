import { useState, useEffect, type FormEvent } from "react";
import { useNavigate, useParams, Link } from "react-router";
import type { WordDetailResponse, WordLookup } from "@app/shared";
import Navbar from "../../../components/Navbar";
import { fetchWord, updateWord } from "../api";
import "./WordsPage.css";
import "./WordFormPage.css";

export default function WordEditPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [isLoadingData, setIsLoadingData] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  const [text, setText] = useState("");
  const [jlpt, setJlpt] = useState("");
  const [readings, setReadings] = useState([{ kana: "", isPrimary: true }]);
  const [senses, setSenses] = useState([{ partOfSpeech: "", glosses: [""] }]);

  useEffect(() => {
    if (!id) return;

    fetchWord(Number(id))
      .then((response: WordDetailResponse) => {
        const data = response.word; // Lấy data từ object response
        setText(data.text);
        setJlpt(data.jlpt ? String(data.jlpt) : "");

        setReadings([{ kana: data.kana || "", isPrimary: true }]);

        if (data.senses && data.senses.length > 0) {
          setSenses(
            data.senses.map((s: WordLookup["senses"][0]) => ({
              partOfSpeech: s.partOfSpeech.join(", "),
              glosses: s.meanings.length > 0 ? s.meanings : [""],
            })),
          );
        } else {
          setSenses([{ partOfSpeech: "", glosses: [""] }]);
        }
      })
      .catch((err: unknown) => {
        setError(
          err instanceof Error ? err.message : "Không thể tải dữ liệu từ vựng.",
        );
      })
      .finally(() => {
        setIsLoadingData(false);
      });
  }, [id]);

  const addReading = () =>
    setReadings([...readings, { kana: "", isPrimary: false }]);
  const removeReading = (index: number) =>
    setReadings(readings.filter((_, i) => i !== index));
  const updateReading = (
    index: number,
    field: string,
    value: string | boolean,
  ) => {
    const newReadings = [...readings];
    newReadings[index] = { ...newReadings[index], [field]: value };
    setReadings(newReadings);
  };

  const addSense = () =>
    setSenses([...senses, { partOfSpeech: "", glosses: [""] }]);
  const removeSense = (index: number) =>
    setSenses(senses.filter((_, i) => i !== index));
  const updateSensePos = (index: number, value: string) => {
    const newSenses = [...senses];
    newSenses[index].partOfSpeech = value;
    setSenses(newSenses);
  };
  const updateGloss = (
    senseIndex: number,
    glossIndex: number,
    value: string,
  ) => {
    const newSenses = [...senses];
    newSenses[senseIndex].glosses[glossIndex] = value;
    setSenses(newSenses);
  };
  const addGloss = (senseIndex: number) => {
    const newSenses = [...senses];
    newSenses[senseIndex].glosses.push("");
    setSenses(newSenses);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!id) return;

    setIsSubmitting(true);
    setError("");

    try {
      const payload = {
        text: text.trim(),
        jlpt: jlpt ? Number(jlpt) : null,
        readings: readings.map((r) => ({
          kana: r.kana.trim(),
          isPrimary: r.isPrimary,
        })),
        senses: senses.map((s, index) => ({
          partOfSpeech: s.partOfSpeech
            .split(",")
            .map((p) => p.trim())
            .filter(Boolean),
          position: index + 1,
          glosses: s.glosses
            .filter((g) => g.trim())
            .map((g) => ({ lang: "vi", text: g.trim() })),
        })),
      };

      await updateWord(Number(id), payload);
      void navigate("/words", {
        state: { message: "Cập nhật từ vựng thành công!" },
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Đã có lỗi xảy ra.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoadingData) {
    return (
      <div className="words-layout content-editor">
        <Navbar />
        <main className="words-main word-editor-main">
          <p role="status">Đang tải dữ liệu từ vựng...</p>
        </main>
      </div>
    );
  }

  return (
    <div className="words-layout content-editor">
      <Navbar />
      <main className="words-main word-editor-main">
        <div className="words-section-heading">
          <div>
            <h1>Chỉnh sửa từ vựng</h1>
          </div>
          <Link to="/words" className="words-back-link">
            Quay lại
          </Link>
        </div>

        {error && (
          <div className="words-state words-error" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="word-editor-form">
          <fieldset>
            <legend>Thông tin cơ bản</legend>
            <div className="word-editor-basics">
              <label>
                Từ vựng (Kanji/Kana) *
                <input
                  type="text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  required
                />
              </label>
              <label>
                Cấp độ JLPT
                <select value={jlpt} onChange={(e) => setJlpt(e.target.value)}>
                  <option value="">Không có</option>
                  {[5, 4, 3, 2, 1].map((l) => (
                    <option key={l} value={l}>
                      N{l}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </fieldset>

          <fieldset>
            <legend>Cách đọc (Kana)</legend>
            {readings.map((r, i) => (
              <div key={i} className="word-editor-reading">
                <input
                  type="text"
                  value={r.kana}
                  onChange={(e) => updateReading(i, "kana", e.target.value)}
                  placeholder="Ví dụ: にほん"
                  aria-label={`Cách đọc ${i + 1}`}
                  required
                />
                <label>
                  <input
                    type="checkbox"
                    checked={r.isPrimary}
                    onChange={(e) =>
                      updateReading(i, "isPrimary", e.target.checked)
                    }
                  />{" "}
                  Chính
                </label>
                {readings.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeReading(i)}
                    className="word-editor-remove"
                  >
                    Xóa
                  </button>
                )}
              </div>
            ))}
            <button type="button" onClick={addReading}>
              + Thêm cách đọc
            </button>
          </fieldset>

          <fieldset>
            <legend>Nghĩa của từ</legend>
            {senses.map((s, i) => (
              <div key={i} className="word-editor-sense">
                <div className="word-editor-sense-heading">
                  <span>
                    <strong>Nghĩa {i + 1}</strong>
                  </span>
                  {senses.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeSense(i)}
                      className="word-editor-remove"
                    >
                      Xóa nghĩa này
                    </button>
                  )}
                </div>
                <label>
                  Từ loại (VD: n, v1, adj-i)
                  <input
                    type="text"
                    value={s.partOfSpeech}
                    onChange={(e) => updateSensePos(i, e.target.value)}
                    placeholder="n, v1"
                  />
                </label>
                <div>
                  <span>Bản dịch tiếng Việt:</span>
                  {s.glosses.map((g, gi) => (
                    <input
                      key={gi}
                      type="text"
                      value={g}
                      aria-label={`Bản dịch ${gi + 1}, nghĩa ${i + 1}`}
                      onChange={(e) => updateGloss(i, gi, e.target.value)}
                      required
                    />
                  ))}
                  <button type="button" onClick={() => addGloss(i)}>
                    + Thêm bản dịch khác
                  </button>
                </div>
              </div>
            ))}
            <button type="button" onClick={addSense}>
              + Thêm nghĩa mới
            </button>
          </fieldset>

          <button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Đang lưu..." : "Cập nhật từ vựng"}
          </button>
        </form>
      </main>
    </div>
  );
}
