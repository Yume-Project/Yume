import { useQuery } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router";
import type { ReadingInput } from "@app/shared";
import { useAuth } from "../../../contexts/auth-context";
import ReadingForm from "../components/ReadingForm";
import ReadingPageShell from "../components/ReadingPageShell";
import { fetchReadingForEdit, updateReading } from "../api";

function sameQuestions(
  before: ReadingInput["questions"],
  after: ReadingInput["questions"],
) {
  return (
    before.length === after.length &&
    before.every((question, index) => {
      const next = after[index];
      return (
        next &&
        question.question === next.question &&
        question.correctIndex === next.correctIndex &&
        question.options.every(
          (option, optionIndex) => option === next.options[optionIndex],
        )
      );
    })
  );
}

export default function ReadingEditPage() {
  const passageId = Number(useParams().id);
  const navigate = useNavigate();
  const { user, isLoading } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const validId = Number.isInteger(passageId) && passageId > 0;
  const query = useQuery({
    queryKey: ["reading-edit", user?.id, passageId],
    queryFn: () => fetchReadingForEdit(passageId),
    enabled: isAdmin && validId,
    retry: false,
    gcTime: 0,
  });
  const initialData = query.data?.passage;

  return (
    <ReadingPageShell backTo="/reading">
      <header className="reading-subpage-heading reading-editor-heading">
        <h1>Chỉnh sửa bài đọc</h1>
        <p>Cập nhật nội dung, bản dịch và câu hỏi đọc hiểu.</p>
      </header>
      {!validId ? (
        <p className="reading-panel reading-message" role="alert">
          Mã bài đọc không hợp lệ.
        </p>
      ) : isLoading ? (
        <p className="reading-panel reading-message" role="status">
          Đang kiểm tra phiên đăng nhập...
        </p>
      ) : !isAdmin ? (
        <p className="reading-panel reading-message" role="alert">
          Bạn không có quyền chỉnh sửa bài đọc.
        </p>
      ) : query.isPending ? (
        <p className="reading-panel reading-message" role="status">
          Đang tải dữ liệu bài đọc...
        </p>
      ) : query.isError ? (
        <p className="reading-panel reading-message" role="alert">
          {query.error.message}
        </p>
      ) : (
        initialData && (
          <ReadingForm
            key={initialData.id}
            initialValues={initialData}
            submitLabel="Cập nhật"
            submittingLabel="Đang cập nhật..."
            onSubmit={async (data) => {
              await updateReading(
                passageId,
                data,
                sameQuestions(initialData.questions, data.questions),
              );
              void navigate("/reading", {
                state: { message: "Cập nhật bài đọc thành công!" },
              });
            }}
            onCancel={() => void navigate("/reading")}
          />
        )
      )}
    </ReadingPageShell>
  );
}
