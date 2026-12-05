import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { adminAuditActionSchema, type AdminAuditResponse } from "@app/shared";
import Navbar from "../../components/Navbar";
import { useAuth } from "../../contexts/auth-context";
import "./AdminAuditPage.css";
const labels: Record<string, string> = {
  GRAMMAR_BULK_JLPT: "Đổi JLPT ngữ pháp hàng loạt",
  GRAMMAR_BULK_DELETE: "Xóa ngữ pháp hàng loạt",
  KANJI_BULK_METADATA: "Đổi phân loại Kanji hàng loạt",
  KANJI_BULK_DELETE: "Xóa Kanji hàng loạt",
  WORD_BULK_JLPT: "Đổi JLPT từ vựng hàng loạt",
  WORD_BULK_DELETE: "Xóa từ vựng hàng loạt",
  READING_BULK_JLPT: "Đổi JLPT bài đọc hàng loạt",
  READING_BULK_DELETE: "Xóa bài đọc hàng loạt",
  SHARED_DECK_BULK_DELETE: "Xóa bộ flashcard dùng chung hàng loạt",
};
const level = (value: number | null | undefined) =>
  value == null ? "Chưa phân loại" : `N${value}`;
export default function AdminAuditPage() {
  const { user, isLoading } = useAuth();
  const [filters, setFilters] = useState("");
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["adminAudit", user?.id, filters, page],
    enabled: user?.role === "ADMIN",
    retry: false,
    queryFn: async () => {
      const response = await fetch(
        `/api/admin/audit-logs?${filters}&page=${page}`,
        { credentials: "include" },
      );
      if (!response.ok) throw new Error("Không thể tải lịch sử quản trị.");
      return (await response.json()) as AdminAuditResponse;
    },
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const params = new URLSearchParams();
    for (const [key, value] of values)
      if (typeof value === "string" && value) params.set(key, value);
    setFilters(params.toString());
    setPage(1);
  }
  return (
    <>
      <Navbar />
      <main className="admin-audit">
        <h1>Lịch sử quản trị</h1>
        {isLoading ? (
          <p>Đang kiểm tra đăng nhập...</p>
        ) : user?.role !== "ADMIN" ? (
          <p>
            Bạn cần quyền quản trị để xem lịch sử.{" "}
            <Link to="/login">Đăng nhập</Link>
          </p>
        ) : (
          <>
            <p>
              Lịch sử thay đổi phân loại và xóa ngữ pháp, Kanji và từ vựng hàng
              loạt từ khi tính năng được triển khai. Ngày lọc tính theo UTC.
            </p>
            <form onSubmit={submit} className="admin-audit-filters">
              <label>
                Thao tác
                <select name="action">
                  <option value="">Tất cả</option>
                  {adminAuditActionSchema.options.map((action) => (
                    <option key={action} value={action}>
                      {labels[action]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Mã quản trị viên
                <input name="actorId" type="number" min="1" max="2147483647" />
              </label>
              <label>
                Từ ngày (UTC)
                <input name="from" type="date" />
              </label>
              <label>
                Đến ngày (UTC)
                <input name="to" type="date" />
              </label>
              <button type="submit">Lọc lịch sử</button>
            </form>
            {query.isPending ? (
              <p role="status">Đang tải lịch sử...</p>
            ) : query.isError ? (
              <p role="alert">
                {query.error.message}{" "}
                <button type="button" onClick={() => void query.refetch()}>
                  Thử lại
                </button>
              </p>
            ) : (
              query.data && (
                <>
                  <p role="status">{query.data.total} thao tác</p>
                  {query.data.items.length === 0 ? (
                    <p>Không có thao tác phù hợp.</p>
                  ) : (
                    <ol className="admin-audit-list">
                      {query.data.items.map((item) => (
                        <li key={item.id}>
                          <h2>{labels[item.action] ?? item.action}</h2>
                          <p>
                            Quản trị viên #{item.actorId} ·{" "}
                            <time dateTime={item.createdAt}>
                              {new Date(item.createdAt).toLocaleString("vi-VN")}
                            </time>
                          </p>
                          <ul>
                            {item.changes.map((change) => (
                              <li key={change.id}>
                                #{change.id} {change.character} {change.title}{" "}
                                {change.pattern} {change.text} {change.name}{" "}
                                {item.action === "GRAMMAR_BULK_JLPT" ||
                                item.action === "WORD_BULK_JLPT" ||
                                item.action === "READING_BULK_JLPT"
                                  ? `${level(change.expectedJlpt)} → ${level(change.jlpt)}`
                                  : item.action === "KANJI_BULK_METADATA"
                                    ? `${change.field === "grade" ? "KANJIDIC2" : "JLPT"}: ${change.field === "grade" ? (change.expected ?? "Chưa phân loại") : level(change.expected)} → ${change.field === "grade" ? (change.value ?? "Chưa phân loại") : level(change.value)}`
                                    : item.action === "KANJI_BULK_DELETE"
                                      ? `— ${change.linkCount ?? 0} liên kết từ vựng đã xóa (giữ từ vựng)`
                                      : item.action === "WORD_BULK_DELETE"
                                        ? `— ${change.readingCount ?? 0} cách đọc, ${change.senseCount ?? 0} nghĩa, ${change.glossCount ?? 0} bản dịch, ${change.linkCount ?? 0} liên kết Kanji đã xóa (giữ Kanji)`
                                        : item.action === "READING_BULK_DELETE"
                                          ? `— ${change.questionCount ?? 0} câu hỏi đã xóa`
                                          : item.action ===
                                              "SHARED_DECK_BULK_DELETE"
                                            ? `— ${change.cardCount ?? 0} thẻ đã xóa (giữ bộ cá nhân)`
                                            : `— ${change.exampleCount ?? 0} ví dụ đã xóa`}
                              </li>
                            ))}
                          </ul>
                        </li>
                      ))}
                    </ol>
                  )}
                  <nav aria-label="Phân trang lịch sử">
                    <button
                      disabled={page <= 1}
                      onClick={() => setPage(page - 1)}
                    >
                      Trang trước
                    </button>
                    <span>
                      Trang {page} /{" "}
                      {Math.max(1, Math.ceil(query.data.total / 20))}
                    </span>
                    <button
                      disabled={page * 20 >= query.data.total}
                      onClick={() => setPage(page + 1)}
                    >
                      Trang sau
                    </button>
                  </nav>
                </>
              )
            )}
          </>
        )}
      </main>
    </>
  );
}
