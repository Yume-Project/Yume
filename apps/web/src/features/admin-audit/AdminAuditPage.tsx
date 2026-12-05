import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { adminAuditActionSchema, type AdminAuditResponse } from "@app/shared";
import Navbar from "../../components/Navbar";
import { useAuth } from "../../contexts/auth-context";
import "./AdminAuditPage.css";
const labels: Record<string, string> = {
  WORD_CREATE: "Tạo từ vựng",
  WORD_UPDATE: "Sửa từ vựng",
  WORD_DELETE: "Xóa từ vựng",
  KANJI_CREATE: "Tạo Kanji",
  KANJI_UPDATE: "Sửa Kanji",
  KANJI_DELETE: "Xóa Kanji",
  GRAMMAR_CREATE: "Tạo ngữ pháp",
  GRAMMAR_UPDATE: "Sửa ngữ pháp",
  GRAMMAR_DELETE: "Xóa ngữ pháp",
  GRAMMAR_BULK_JLPT: "Đổi JLPT ngữ pháp hàng loạt",
  GRAMMAR_BULK_DELETE: "Xóa ngữ pháp hàng loạt",
  KANJI_BULK_METADATA: "Đổi phân loại Kanji hàng loạt",
  KANJI_BULK_DELETE: "Xóa Kanji hàng loạt",
  WORD_BULK_JLPT: "Đổi JLPT từ vựng hàng loạt",
  WORD_BULK_DELETE: "Xóa từ vựng hàng loạt",
  READING_BULK_JLPT: "Đổi JLPT bài đọc hàng loạt",
  READING_BULK_DELETE: "Xóa bài đọc hàng loạt",
  WEB_IMPORT_BATCH: "Nhập dữ liệu trên web — lô đã lưu",
  SHARED_DECK_BULK_DELETE: "Xóa bộ flashcard dùng chung hàng loạt",
};
const importKindLabels: Record<string, string> = {
  grammar: "Ngữ pháp",
  vocabulary: "Từ vựng",
  kanji: "Kanji",
  reading: "Bài đọc",
  flashcards: "Flashcard",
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
              Lịch sử các thao tác quản trị được ghi nhận từ khi từng tính năng
              được triển khai. Ngày lọc tính theo UTC.
            </p>
            <p>
              Lịch sử nhập dữ liệu ghi từng lô đã lưu, không phải trạng thái
              hoàn tất của toàn bộ lượt nhập.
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
                                {item.action === "WEB_IMPORT_BATCH"
                                  ? `Lô ${change.id}`
                                  : `#${change.id}`}{" "}
                                {change.character} {change.title}{" "}
                                {change.pattern} {change.text} {change.name}{" "}
                                {item.action === "WEB_IMPORT_BATCH"
                                  ? `Lượt ${change.runId} · ${change.contentTypes?.map((kind) => importKindLabels[kind] ?? kind).join(", ")} · ${change.recordCount ?? 0} bản ghi: ${change.imported ?? 0} đã nhập, ${change.skipped ?? 0} bỏ qua, ${change.conflict ?? 0} xung đột`
                                  : item.action === "GRAMMAR_BULK_JLPT" ||
                                      item.action === "WORD_BULK_JLPT" ||
                                      item.action === "READING_BULK_JLPT"
                                    ? `${level(change.expectedJlpt)} → ${level(change.jlpt)}`
                                    : item.action === "KANJI_BULK_METADATA"
                                      ? `${change.field === "grade" ? "KANJIDIC2" : "JLPT"}: ${change.field === "grade" ? (change.expected ?? "Chưa phân loại") : level(change.expected)} → ${change.field === "grade" ? (change.value ?? "Chưa phân loại") : level(change.value)}`
                                      : item.action === "KANJI_BULK_DELETE" ||
                                          item.action === "KANJI_DELETE"
                                        ? `— ${change.linkCount ?? 0} liên kết từ vựng đã xóa (giữ từ vựng)`
                                        : item.action === "WORD_BULK_DELETE" ||
                                            item.action === "WORD_DELETE"
                                          ? `— ${change.readingCount ?? 0} cách đọc, ${change.senseCount ?? 0} nghĩa, ${change.glossCount ?? 0} bản dịch, ${change.linkCount ?? 0} liên kết Kanji đã xóa (giữ Kanji)${item.action === "WORD_DELETE" ? ` · ${change.favoriteCount ?? 0} lượt yêu thích đã xóa` : ""}`
                                          : item.action ===
                                              "READING_BULK_DELETE"
                                            ? `— ${change.questionCount ?? 0} câu hỏi đã xóa`
                                            : item.action ===
                                                "SHARED_DECK_BULK_DELETE"
                                              ? `— ${change.cardCount ?? 0} thẻ đã xóa (giữ bộ cá nhân)`
                                              : item.action === "GRAMMAR_CREATE"
                                                ? `— ${change.exampleCount ?? 0} ví dụ đã tạo`
                                                : item.action ===
                                                    "GRAMMAR_UPDATE"
                                                  ? "— xem chi tiết trước/sau"
                                                  : item.action ===
                                                        "KANJI_CREATE" ||
                                                      item.action ===
                                                        "KANJI_UPDATE"
                                                    ? "— xem chi tiết"
                                                    : item.action ===
                                                          "WORD_CREATE" ||
                                                        item.action ===
                                                          "WORD_UPDATE"
                                                      ? "— xem chi tiết"
                                                      : `— ${change.exampleCount ?? 0} ví dụ đã xóa`}
                                {(change.before || change.after) && (
                                  <details>
                                    <summary>Chi tiết thay đổi</summary>
                                    {(["before", "after"] as const).map(
                                      (side) => {
                                        const snapshot = change[side];
                                        return snapshot ? (
                                          <div key={side}>
                                            <h3>
                                              {side === "before"
                                                ? "Trước"
                                                : "Sau"}
                                            </h3>
                                            <p>
                                              {snapshot.title} ·{" "}
                                              {snapshot.pattern} ·{" "}
                                              {level(snapshot.jlpt)}
                                            </p>
                                            <p>{snapshot.meaning}</p>
                                            <ul>
                                              {snapshot.examples?.map(
                                                (example, index) => (
                                                  <li key={example.id ?? index}>
                                                    {example.japanese} ·{" "}
                                                    {example.reading} ·{" "}
                                                    {example.vietnamese}
                                                  </li>
                                                ),
                                              )}
                                            </ul>
                                          </div>
                                        ) : null;
                                      },
                                    )}
                                  </details>
                                )}
                                {(change.kanjiBefore || change.kanjiAfter) && (
                                  <details>
                                    <summary>Chi tiết Kanji</summary>
                                    {(
                                      ["kanjiBefore", "kanjiAfter"] as const
                                    ).map((side) => {
                                      const snapshot = change[side];
                                      return snapshot ? (
                                        <div key={side}>
                                          <h3>
                                            {side === "kanjiBefore"
                                              ? "Trước"
                                              : "Sau"}
                                          </h3>
                                          <p>
                                            {snapshot.character} ·{" "}
                                            {level(snapshot.jlpt)}
                                          </p>
                                          <p>
                                            Số nét:{" "}
                                            {snapshot.strokeCount ?? "Chưa có"}{" "}
                                            · Bộ thủ:{" "}
                                            {snapshot.radical ?? "Chưa có"} ·
                                            KANJIDIC2:{" "}
                                            {snapshot.grade ?? "Chưa phân loại"}
                                          </p>
                                        </div>
                                      ) : null;
                                    })}
                                  </details>
                                )}
                                {(change.wordBefore || change.wordAfter) && (
                                  <details>
                                    <summary>Chi tiết từ vựng</summary>
                                    {(["wordBefore", "wordAfter"] as const).map(
                                      (side) => {
                                        const snapshot = change[side];
                                        return snapshot ? (
                                          <div key={side}>
                                            <h3>
                                              {side === "wordBefore"
                                                ? "Trước"
                                                : "Sau"}
                                            </h3>
                                            <p>
                                              {snapshot.text} ·{" "}
                                              {level(snapshot.jlpt)}
                                            </p>
                                            <ul>
                                              {snapshot.readings.map(
                                                (reading, index) => (
                                                  <li key={index}>
                                                    {reading.kana}
                                                    {reading.isPrimary
                                                      ? " (chính)"
                                                      : ""}
                                                  </li>
                                                ),
                                              )}
                                            </ul>
                                            <ul>
                                              {snapshot.senses.map(
                                                (sense, index) => (
                                                  <li key={index}>
                                                    {sense.partOfSpeech.join(
                                                      ", ",
                                                    )}
                                                    <ul>
                                                      {sense.glosses.map(
                                                        (gloss, i) => (
                                                          <li key={i}>
                                                            {gloss.lang}:{" "}
                                                            {gloss.text}
                                                          </li>
                                                        ),
                                                      )}
                                                    </ul>
                                                  </li>
                                                ),
                                              )}
                                            </ul>
                                          </div>
                                        ) : null;
                                      },
                                    )}
                                  </details>
                                )}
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
