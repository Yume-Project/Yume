import homeHero from "../assets/home-hero.webp";
import Navbar from "../components/Navbar";
import "./HomePage.css";

export default function HomePage() {
  return (
    <div className="home-layout">
      <Navbar />

      <main className="home-main">
        {/* Hero Section */}
        <section className="hero-section">
          <div className="hero-content">
            <h1 className="hero-title">
              Học tiếng Nhật,
              <br />
              từng bước một
            </h1>
            <p className="hero-desc">
              YUME giúp bạn học tiếng Nhật từ con số 0. Làm quen với từ vựng,
              Kanji và ngữ pháp cơ bản, rồi luyện đọc và ôn tập bằng flashcard
              theo nhịp của mình.
            </p>
          </div>

          <img
            className="home-hero-image"
            src={homeHero}
            width={1024}
            height={576}
            alt="Người học luyện viết tiếng Nhật với sổ tay và bảng chữ cái"
            fetchPriority="high"
          />
        </section>

        <section className="home-phrase" aria-labelledby="home-phrase-title">
          <h2 id="home-phrase-title">Câu tiếng Nhật hôm nay</h2>
          <p className="home-phrase-japanese" lang="ja">
            はじめまして。
          </p>
          <p className="home-phrase-reading" lang="ja-Latn">
            Hajimemashite.
          </p>
          <p>Rất vui được làm quen.</p>
          <p className="home-phrase-note">Dùng khi gặp ai đó lần đầu.</p>
        </section>
      </main>
    </div>
  );
}
