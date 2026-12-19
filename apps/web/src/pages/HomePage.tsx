import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import Navbar from "../components/Navbar";
import { fetchGrammarList } from "../features/grammar/api";
import { fetchReadingList } from "../features/reading/api";
import "./HomePage.css";

const destinations = [
  ["/words", "Từ vựng", "言葉", "Tra nghĩa và cách đọc."],
  ["/kanji", "Kanji", "学", "Tra cứu chữ Hán và từ liên quan."],
  ["/grammar", "Ngữ pháp", "〜てみる", "Tìm hiểu cấu trúc qua ví dụ."],
  ["/reading", "Luyện đọc", "読む", "Đọc tiếng Nhật theo cấp độ JLPT."],
  ["/flashcards", "Flashcard", "単語カード", "Ôn tập với bộ thẻ của bạn."],
];

export default function HomePage() {
  const [input, setInput] = useState("");
  const [keyword, setKeyword] = useState("");
  const grammar = useQuery({
    queryKey: ["home-grammar", keyword],
    queryFn: () => fetchGrammarList(1, 1, keyword || undefined),
    retry: false,
  });
  const reading = useQuery({
    queryKey: ["home-reading"],
    queryFn: () => fetchReadingList(1, null),
    retry: false,
  });
  const entry = grammar.data?.grammars[0];
  return (
    <div className="editorial-home">
      <Navbar />
      <main className="editorial-home-main">
        <section className="editorial-hero" aria-labelledby="home-title">
          <div className="editorial-intro">
            <h1 id="home-title">
              Học tiếng Nhật
              <br />
              mỗi ngày<span>.</span>
            </h1>
            <p>Tra cứu, luyện đọc và ghi nhớ theo nhịp của bạn.</p>
            <div className="editorial-hero-actions">
              <Link className="editorial-button" to="/reading">
                Bắt đầu học →
              </Link>
              <Link className="editorial-link" to="/words">
                Tra từ điển →
              </Link>
            </div>
          </div>
          <div className="editorial-home-lookup">
            <form
              role="search"
              onSubmit={(event) => {
                event.preventDefault();
                setKeyword(input.trim());
              }}
            >
              <label htmlFor="home-lookup">Tra ngữ pháp</label>
              <div>
                <input
                  id="home-lookup"
                  type="search"
                  placeholder="Mẫu tiếng Nhật hoặc nghĩa tiếng Việt"
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                />
                <button type="submit" aria-label="Tìm ngữ pháp">
                  →
                </button>
              </div>
            </form>
            {grammar.isPending ? (
              <p role="status">Đang tải ngữ pháp…</p>
            ) : grammar.isError ? (
              <div role="alert">
                <p>Chưa thể tải nội dung.</p>
                <button type="button" onClick={() => void grammar.refetch()}>
                  Thử lại
                </button>
              </div>
            ) : entry ? (
              <article>
                <p className="editorial-kicker">
                  Ngữ pháp{entry.jlpt ? ` · N${entry.jlpt}` : ""}
                </p>
                <h2 lang="ja">{entry.pattern}</h2>
                <p className="editorial-entry-meaning">{entry.meaning}</p>
                <Link className="editorial-link" to={`/grammar/${entry.id}`}>
                  Xem giải thích và ví dụ →
                </Link>
              </article>
            ) : (
              <p role="status">
                Không tìm thấy mẫu phù hợp. Thử một từ khóa khác.
              </p>
            )}
            <p className="editorial-home-note">
              Tra từ vựng cần <Link to="/login">đăng nhập</Link>.
            </p>
          </div>
        </section>
        <nav className="editorial-subjects" aria-label="Nội dung học tập">
          {destinations.map(([to, label, japanese, description]) => (
            <Link to={to} key={to}>
              <strong>{label} →</strong>
              <span lang="ja">{japanese}</span>
              <small>{description}</small>
            </Link>
          ))}
        </nav>
        <section
          className="editorial-library"
          aria-labelledby="home-reading-title"
        >
          <header>
            <div>
              <h2 id="home-reading-title">Luyện đọc</h2>
              <p>Đọc hiểu các bài đọc theo trình độ JLPT.</p>
            </div>
            <Link className="editorial-link" to="/reading">
              Xem tất cả →
            </Link>
          </header>
          {reading.isPending ? (
            <p role="status">Đang tải bài đọc…</p>
          ) : reading.isError ? (
            <div role="alert">
              <p>Chưa thể tải bài đọc.</p>
              <button type="button" onClick={() => void reading.refetch()}>
                Thử lại
              </button>
            </div>
          ) : reading.data?.passages.length ? (
            <ul>
              {reading.data.passages.slice(0, 3).map((passage) => (
                <li key={passage.id}>
                  <span className="editorial-reading-level">
                    {passage.jlpt ? `JLPT N${passage.jlpt}` : "Chưa phân cấp"}
                  </span>
                  <div>
                    <h3 lang="ja">{passage.title}</h3>
                    {passage.excerpt && <p lang="ja">{passage.excerpt}</p>}
                  </div>
                  <Link
                    className="editorial-link"
                    to={`/reading/${passage.id}`}
                    aria-label={`Đọc bài: ${passage.title}`}
                  >
                    Đọc bài →
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p>Chưa có bài đọc.</p>
          )}
        </section>
      </main>
      <footer className="editorial-footer">
        ゆ yume. <span>Học tiếng Nhật theo nhịp của bạn.</span>
      </footer>
    </div>
  );
}
