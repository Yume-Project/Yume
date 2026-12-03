import { Link } from "react-router";
import HomeHeader from "../features/home/HomeHeader";
import HomePractice from "../features/home/HomePractice";
import LearningIcon from "../features/home/LearningIcon";
import { learningLinks } from "../features/home/home-navigation";
import studyDesk from "../features/home/study-desk.webp";
import "./HomePage.css";

const startingPoints = [
  {
    to: "/words",
    title: "Từ vựng cơ bản",
    icon: "book",
    description:
      "Học những từ thông dụng trong cuộc sống hằng ngày, phù hợp cho người mới bắt đầu.",
  },
  {
    to: "/grammar",
    title: "Ngữ pháp N5",
    icon: "layers",
    description:
      "Làm quen với các mẫu ngữ pháp cơ bản và luyện đặt câu đơn giản.",
  },
  {
    to: "/flashcards",
    title: "Ôn tập bằng flashcard",
    icon: "cards",
    description:
      "Ghi nhớ từ vựng và mẫu câu bằng thẻ hai mặt, rồi ôn lại theo nhịp của bạn.",
  },
] as const;

export default function HomePage() {
  return (
    <div className="yume-home">
      <HomeHeader />
      <main>
        <section
          className="yume-home__container yume-home__hero"
          aria-labelledby="home-title"
        >
          <div>
            <h1 id="home-title">
              Học tiếng Nhật
              <br className="yume-home__title-break" /> từ con số 0
            </h1>
            <p>
              Bắt đầu với từ vựng và ngữ pháp cơ bản, rồi luyện đọc và ôn tập
              bằng flashcard.
            </p>
            <div className="yume-home__hero-actions">
              <a className="yume-home__button" href="#bat-dau">
                Bắt đầu học
              </a>
              <Link
                className="yume-home__button yume-home__button--outline"
                to="/words"
              >
                Tra từ điển
              </Link>
            </div>
          </div>
          <img
            className="yume-home__hero-image"
            src={studyDesk}
            width="492"
            height="406"
            alt="Sổ tay và thẻ từ vựng tiếng Nhật trên bàn học"
            fetchPriority="high"
          />
        </section>

        <section
          className="yume-home__start"
          id="bat-dau"
          aria-labelledby="home-start-title"
        >
          <div className="yume-home__container">
            <h2 id="home-start-title">Bắt đầu từ đâu?</h2>
            <div className="yume-home__start-grid">
              {startingPoints.map(({ to, title, icon, description }) => (
                <Link
                  to={to}
                  state={to === "/grammar" ? { jlpt: "5" } : undefined}
                  className="yume-home__card yume-home__start-card"
                  key={to}
                >
                  <LearningIcon name={icon} />
                  <h3>{title}</h3>
                  <p>{description}</p>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <HomePractice />
      </main>
      <footer className="yume-home__footer">
        <div className="yume-home__container">
          <Link className="yume-home__brand" to="/">
            YUME
          </Link>
          <nav className="yume-home__links" aria-label="Điều hướng cuối trang">
            {learningLinks.map(({ to, label }) => (
              <Link key={to} to={to}>
                {label}
              </Link>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}
