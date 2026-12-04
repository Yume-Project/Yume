import { useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import {
  CONTENT_IMPORT_FILE_BYTES,
  CONTENT_IMPORT_KINDS,
  CONTENT_IMPORT_MANIFEST,
  CONTENT_IMPORT_MANIFEST_BYTES,
  CONTENT_IMPORT_RECORD_LIMIT,
  type ContentImportPreview,
  type ErrorResponse,
} from "@app/shared";
import Navbar from "../../components/Navbar";
import { useAuth } from "../../contexts/auth-context";
import "./ContentImportPage.css";

const supportedFiles = CONTENT_IMPORT_KINDS.map((kind) => `${kind}.ndjson`);
const countLabels = {
  total: "Tổng số bản ghi",
  valid: "Hợp lệ",
  invalid: "Không hợp lệ",
  new: "Bản ghi mới",
  unchanged: "Đã nhập với cùng nội dung nguồn",
  duplicate: "Trùng trong tệp tải lên",
  conflict: "Xung đột với dữ liệu hiện có",
} satisfies Record<keyof ContentImportPreview["counts"], string>;

async function loadPreview(files: File[]): Promise<ContentImportPreview> {
  const body = new FormData();
  for (const file of files) body.append("files", file);

  const response = await fetch("/api/admin/content-import/preview", {
    method: "POST",
    credentials: "include",
    body,
  });
  if (!response.ok) {
    const details = (await response
      .json()
      .catch(() => null)) as ErrorResponse | null;
    if (response.status === 401)
      throw new Error("Vui lòng đăng nhập để tiếp tục.");
    if (response.status === 403)
      throw new Error("Bạn không có quyền xem trước dữ liệu nhập.");
    throw new Error(
      details?.error?.code === "BAD_REQUEST"
        ? details.error.message
        : "Không thể xem trước dữ liệu. Vui lòng thử lại.",
    );
  }
  return (await response.json()) as ContentImportPreview;
}

function checkFiles(files: File[]) {
  const names = new Set(files.map(({ name }) => name));
  if (!supportedFiles.some((name) => names.has(name))) {
    return "Chọn ít nhất một tệp NDJSON được hỗ trợ.";
  }
  if (names.size !== files.length) return "Mỗi tên tệp chỉ được chọn một lần.";
  for (const file of files) {
    if (file.name === CONTENT_IMPORT_MANIFEST) {
      if (file.size > CONTENT_IMPORT_MANIFEST_BYTES)
        return "manifest.json vượt quá 64 KiB.";
    } else if (!supportedFiles.includes(file.name)) {
      return "Có tệp không thuộc định dạng nhập dữ liệu được hỗ trợ.";
    } else if (file.size > CONTENT_IMPORT_FILE_BYTES) {
      return `${file.name} vượt quá 4 MiB.`;
    }
  }
  return "";
}

export default function ContentImportPage() {
  const { user, isLoading } = useAuth();
  const [files, setFiles] = useState<File[]>([]);
  const [preview, setPreview] = useState<ContentImportPreview>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (user?.role !== "ADMIN" || submitting.current) return;
    const validation = checkFiles(files);
    setError(validation);
    setPreview(undefined);
    if (validation) return;

    submitting.current = true;
    setPending(true);
    try {
      setPreview(await loadPreview(files));
    } catch (cause) {
      const message =
        cause instanceof TypeError
          ? "Không thể kết nối đến máy chủ."
          : cause instanceof Error
            ? cause.message
            : "Không thể xem trước dữ liệu.";
      setError(message);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <div className="content-import-layout">
      <Navbar />
      <main className="content-import">
        <Link to="/admin/dashboard">← Bảng điều khiển</Link>
        <h1>Nhập dữ liệu</h1>
        {isLoading ? (
          <p role="status">Đang kiểm tra phiên đăng nhập...</p>
        ) : user?.role !== "ADMIN" ? (
          <p role="alert">
            {user ? (
              "Bạn không có quyền truy cập trang này."
            ) : (
              <Link to="/login">Đăng nhập để tiếp tục</Link>
            )}
          </p>
        ) : (
          <>
            <form
              onSubmit={(event) => void submit(event)}
              className="content-import-form"
            >
              <label htmlFor="content-import-files">Tệp dữ liệu</label>
              <p id="content-import-formats">
                {supportedFiles.join(", ")}. Có thể kèm{" "}
                <code>manifest.json</code> để lưu thông tin nguồn và giấy phép
                trong bản xem trước.
              </p>
              <p id="content-import-limits">
                Tối đa 4 MiB mỗi tệp NDJSON, 64 KiB cho manifest và{" "}
                {CONTENT_IMPORT_RECORD_LIMIT.toLocaleString("vi-VN")} bản ghi
                mỗi lượt.
              </p>
              <input
                id="content-import-files"
                type="file"
                multiple
                accept=".ndjson,.json"
                aria-describedby="content-import-formats content-import-limits"
                disabled={pending}
                onChange={(event) => {
                  setFiles(Array.from(event.currentTarget.files ?? []));
                  setPreview(undefined);
                  setError("");
                }}
              />
              <button type="submit" disabled={pending || files.length === 0}>
                Xem trước dữ liệu
              </button>
            </form>
            {pending && <p role="status">Đang kiểm tra dữ liệu tải lên...</p>}
            {error && (
              <p className="content-import-error" role="alert">
                {error}
              </p>
            )}
            {preview && (
              <section
                className="content-import-results"
                aria-labelledby="content-import-result"
              >
                <h2 id="content-import-result">Kết quả xem trước</h2>
                <p role="status">Đã kiểm tra tệp. Danh mục chưa có thay đổi.</p>
                <dl>
                  {Object.entries(countLabels).map(([key, label]) => (
                    <div key={key}>
                      <dt>{label}</dt>
                      <dd>
                        {preview.counts[
                          key as keyof typeof countLabels
                        ].toLocaleString("vi-VN")}
                      </dd>
                    </div>
                  ))}
                </dl>
                {preview.counts.unchanged > 0 && (
                  <p>
                    Biên nhận xác nhận nội dung nguồn từng được nhập. Bản ghi
                    trong danh mục có thể đã được chỉnh sửa.
                  </p>
                )}
                {preview.diagnostics.length > 0 && (
                  <div className="content-import-table">
                    <table>
                      <caption>Chi tiết cần kiểm tra</caption>
                      <thead>
                        <tr>
                          <th scope="col">Tệp</th>
                          <th scope="col">Dòng</th>
                          <th scope="col">Chi tiết</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.diagnostics.map(({ file, line, message }) => (
                          <tr key={`${file}:${line}`}>
                            <td>{file}</td>
                            <td>{line}</td>
                            <td>{message}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {preview.omittedDiagnostics > 0 && (
                  <p>
                    Còn {preview.omittedDiagnostics.toLocaleString("vi-VN")}{" "}
                    dòng không hiển thị trong bảng.
                  </p>
                )}
                {preview.provenance && (
                  <details>
                    <summary>Thông tin nguồn và giấy phép</summary>
                    <pre>{JSON.stringify(preview.provenance, null, 2)}</pre>
                  </details>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
