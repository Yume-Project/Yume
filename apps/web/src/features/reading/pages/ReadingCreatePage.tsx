import { useNavigate } from "react-router";
import type { ReadingInput } from "@app/shared";
import ReadingForm from "../components/ReadingForm";
import ReadingPageShell from "../components/ReadingPageShell";
import { createReading } from "../api";

export default function ReadingCreatePage() {
  const navigate = useNavigate();

  async function handleCreate(data: ReadingInput) {
    await createReading(data);
    void navigate("/reading", {
      state: { message: "Thêm bài đọc thành công!" },
    });
  }

  return (
    <ReadingPageShell backTo="/reading">
      <header className="reading-subpage-heading reading-editor-heading">
        <h1>Thêm bài đọc mới</h1>
        <p>Thêm nội dung tiếng Nhật, bản dịch và câu hỏi đọc hiểu.</p>
      </header>
      <ReadingForm
        submitLabel="Lưu bài đọc"
        submittingLabel="Đang lưu..."
        onSubmit={handleCreate}
        onCancel={() => void navigate("/reading")}
      />
    </ReadingPageShell>
  );
}
