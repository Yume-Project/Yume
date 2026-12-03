import type { ReactNode } from "react";
import { Link } from "react-router";
import "./AuthPage.css";

type Props = {
  title: string;
  description: string;
  children: ReactNode;
  footer: ReactNode;
};

export default function AuthPageLayout({
  title,
  description,
  children,
  footer,
}: Props) {
  return (
    <main className="auth-page">
      <Link to="/" className="auth-brand" aria-label="YUME, trang chủ">
        <img src="/yume-logo.svg" alt="" width={46} height={46} />
        YUME
      </Link>
      <section className="auth-card" aria-labelledby="auth-title">
        <header>
          <h1 id="auth-title">{title}</h1>
          <p>{description}</p>
        </header>
        {children}
        <p className="auth-footer">{footer}</p>
      </section>
    </main>
  );
}
