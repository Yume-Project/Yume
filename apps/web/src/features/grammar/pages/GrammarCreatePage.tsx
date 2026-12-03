import { Link, useLocation, useNavigate } from "react-router";
import type { GrammarCreateInput } from "@app/shared";
import Navbar from "../../../components/Navbar";
import { useAuth } from "../../../contexts/auth-context";
import GrammarForm from "../components/GrammarForm";
import { createGrammar } from "../api";

import type { GrammarListLocationState } from "./GrammarListPage";

function GrammarCreatePage() {
  const { user, isLoading: isAuthLoading } = useAuth();
  const navigate = useNavigate();
  const listState = useLocation().state as GrammarListLocationState | null;

  async function handleSubmit(input: GrammarCreateInput) {
    await createGrammar(input);
    void navigate("/grammar", {
      state: { ...listState, successMessage: "Thêm ngữ pháp thành công." },
    });
  }

  if (isAuthLoading) {
    return (
      <main>
        <p>Đang kiểm tra phiên đăng nhập...</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main>
        <p>
          Vui lòng <Link to="/login">đăng nhập</Link> để tiếp tục.
        </p>
      </main>
    );
  }

  if (user.role !== "ADMIN") {
    return (
      <main>
        <p>Bạn không có quyền truy cập trang này.</p>
        <Link to="/grammar">Về danh sách ngữ pháp</Link>
      </main>
    );
  }

  return (
    <div className="grammar-create-layout content-editor">
      <Navbar />
      <GrammarForm
        mode="create"
        onSubmit={handleSubmit}
        onCancel={() => void navigate("/grammar", { state: listState })}
      />
    </div>
  );
}

export default GrammarCreatePage;
