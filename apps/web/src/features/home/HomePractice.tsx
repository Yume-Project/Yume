import { Link } from "react-router";
import LearningIcon from "./LearningIcon";

export default function HomePractice() {
  return (
    <section
      className="yume-home__container yume-home__practice"
      aria-labelledby="home-practice-title"
    >
      <h2 id="home-practice-title">Luyện tập thêm</h2>
      <p>
        Tra cứu Kanji, luyện đọc câu và đoạn văn ngắn để làm quen với tiếng
        Nhật.
      </p>
      <div className="yume-home__practice-grid">
        <article className="yume-home__card yume-home__practice-card">
          <h3>
            <LearningIcon name="search" /> Tra cứu Kanji
          </h3>
          <p>Tìm cách đọc và các từ có chứa chữ Kanji.</p>
          <div className="yume-home__sample">
            <div className="yume-home__kanji">
              <span lang="ja">日</span>
              <dl>
                <div>
                  <dt>Nghĩa</dt>
                  <dd>ngày, mặt trời</dd>
                </div>
                <div>
                  <dt>Âm On</dt>
                  <dd lang="ja">ニチ、ジツ</dd>
                </div>
                <div>
                  <dt>Âm Kun</dt>
                  <dd lang="ja">ひ、-び、-か</dd>
                </div>
              </dl>
            </div>
            <div className="yume-home__example">
              <p lang="ja">今日は日曜日です。</p>
              <p>Hôm nay là Chủ nhật.</p>
            </div>
          </div>
          <Link to="/kanji">Tra cứu Kanji</Link>
        </article>
        <article className="yume-home__card yume-home__practice-card">
          <h3>
            <LearningIcon name="book" /> Luyện đọc tiếng Nhật
          </h3>
          <p>Đọc các câu và đoạn văn ngắn có bản dịch tiếng Việt.</p>
          <div className="yume-home__sample">
            <p className="yume-home__sentence" lang="ja">
              これは本です。
            </p>
            <div className="yume-home__example">
              <p>
                <strong>Nghĩa</strong> Đây là một quyển sách.
              </p>
              <p>
                <strong>Từ vựng</strong>
              </p>
              <ul>
                <li>
                  <span lang="ja">これ</span> – cái này
                </li>
                <li>
                  <span lang="ja">は</span> – trợ từ chỉ chủ đề
                </li>
                <li>
                  <span lang="ja">本（ほん）</span> – sách
                </li>
              </ul>
            </div>
          </div>
          <Link to="/reading">Luyện đọc ngay</Link>
        </article>
      </div>
    </section>
  );
}
