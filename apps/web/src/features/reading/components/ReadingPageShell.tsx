import type { ReactNode } from "react";
import { Link } from "react-router";
import Navbar from "../../../components/Navbar";
import "../pages/ReadingSubpages.css";

export default function ReadingPageShell({
  backTo,
  backLabel = "Quay lại danh sách",
  children,
}: {
  backTo: string;
  backLabel?: string;
  children: ReactNode;
}) {
  return (
    <div className="reading-subpage">
      <Navbar />
      <main className="reading-subpage-main">
        <Link to={backTo} className="reading-back">
          <span aria-hidden="true">←</span> {backLabel}
        </Link>
        {children}
      </main>
    </div>
  );
}
