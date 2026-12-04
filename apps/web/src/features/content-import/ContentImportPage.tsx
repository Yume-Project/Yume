import { useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CONTENT_IMPORT_APPLY_BYTES,
  CONTENT_IMPORT_APPLY_RECORD_LIMIT,
  CONTENT_IMPORT_FILE_BYTES,
  CONTENT_IMPORT_KINDS,
  CONTENT_IMPORT_MANIFEST,
  CONTENT_IMPORT_MANIFEST_BYTES,
  CONTENT_IMPORT_RECORD_LIMIT,
  CONTENT_IMPORT_PREVIEW_HEADER,
  CONTENT_IMPORT_RUN_HEADER,
  type ContentImportRun,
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

const importPath = "/api/admin/content-import";

async function readResponse<T>(
  response: Response,
  fallback: string,
): Promise<T> {
  if (!response.ok) {
    const details = (await response
      .json()
      .catch(() => null)) as ErrorResponse | null;
    if (response.status === 401)
      throw new Error("Vui lòng đăng nhập để tiếp tục.");
    if (response.status === 403)
      throw new Error("Bạn không có quyền nhập dữ liệu.");
    throw new Error(
      details?.error?.code === "BAD_REQUEST" ||
        details?.error?.code === "CONFLICT"
        ? details.error.message
        : fallback,
    );
  }
  return (await response.json()) as T;
}

async function sendFiles<T>(
  action: "preview" | "apply",
  files: File[],
  fallback: string,
  headers?: HeadersInit,
) {
  const body = new FormData();
  for (const file of files) body.append("files", file);
  const response = await fetch(`${importPath}/${action}`, {
    method: "POST",
    credentials: "include",
    headers,
    body,
  });
  return readResponse<T>(response, fallback);
}

async function fetchRun(id: string) {
  const response = await fetch(`${importPath}/runs/${id}`, {
    credentials: "include",
  });
  if (response.status === 404) return null;
  return readResponse<ContentImportRun>(
    response,
    "Không thể tải tiến độ nhập dữ liệu.",
  );
}

type RunReference = { id: string; submittedAt: number };

function restoreRun(actorId: number): RunReference | undefined {
  try {
    const stored = window.sessionStorage.getItem(
      `yume.content-import.${actorId}`,
    );
    if (!stored) return;
    const value = JSON.parse(stored) as Partial<RunReference>;
    if (typeof value.id === "string" && typeof value.submittedAt === "number") {
      return { id: value.id, submittedAt: value.submittedAt };
    }
  } catch {
    return undefined;
  }
}

function errorMessage(cause: unknown, fallback: string) {
  if (cause instanceof TypeError) return "Không thể kết nối đến máy chủ.";
  return cause instanceof Error ? cause.message : fallback;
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
          <ContentImportWorkspace key={user.id} actorId={user.id} />
        )}
      </main>
    </div>
  );
}

function ContentImportWorkspace({ actorId }: { actorId: number }) {
  const [files, setFiles] = useState<File[]>([]);
  const [preview, setPreview] = useState<ContentImportPreview>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState<"preview" | "apply" | null>(null);
  const [runRef, setRunRef] = useState(() => restoreRun(actorId));
  const submitting = useRef(false);
  const queryClient = useQueryClient();
  const runQuery = useQuery({
    queryKey: ["contentImportRun", actorId, runRef?.id],
    queryFn: runRef ? () => fetchRun(runRef.id) : skipToken,
    refetchInterval: ({ state }) =>
      state.data?.status === "RUNNING" ||
      (!state.data && runRef && Date.now() - runRef.submittedAt < 120_000)
        ? 1_500
        : false,
  });
  const run = runQuery.data;
  const tooLarge = Boolean(
    preview &&
    (preview.counts.total > CONTENT_IMPORT_APPLY_RECORD_LIMIT ||
      files.reduce((total, file) => total + file.size, 0) >
        CONTENT_IMPORT_APPLY_BYTES),
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const validation = checkFiles(files);
    setError(validation);
    setPreview(undefined);
    if (validation) return;

    submitting.current = true;
    setPending("preview");
    try {
      setPreview(
        await sendFiles<ContentImportPreview>(
          "preview",
          files,
          "Không thể xem trước dữ liệu. Vui lòng thử lại.",
        ),
      );
    } catch (cause) {
      setError(errorMessage(cause, "Không thể xem trước dữ liệu."));
    } finally {
      submitting.current = false;
      setPending(null);
    }
  }

  async function confirmImport() {
    if (
      !preview?.previewToken ||
      tooLarge ||
      submitting.current ||
      run?.status === "RUNNING"
    )
      return;
    submitting.current = true;
    setPending("apply");
    setError("");
    const reference = { id: crypto.randomUUID(), submittedAt: Date.now() };
    setRunRef(reference);
    try {
      window.sessionStorage.setItem(
        `yume.content-import.${actorId}`,
        JSON.stringify(reference),
      );
    } catch {
      // The current tab can show progress even when the browser blocks storage.
    }

    try {
      const result = await sendFiles<ContentImportRun>(
        "apply",
        files,
        "Không thể xác nhận kết quả. Hãy kiểm tra tiến độ trước khi thử lại.",
        {
          [CONTENT_IMPORT_PREVIEW_HEADER]: preview.previewToken,
          [CONTENT_IMPORT_RUN_HEADER]: reference.id,
        },
      );
      queryClient.setQueryData(
        ["contentImportRun", actorId, reference.id],
        result,
      );
      if (result.status === "COMPLETED") setPreview(undefined);
    } catch (cause) {
      setError(errorMessage(cause, "Không thể xác nhận kết quả nhập dữ liệu."));
      void queryClient.invalidateQueries({
        queryKey: ["contentImportRun", actorId, reference.id],
      });
    } finally {
      submitting.current = false;
      setPending(null);
    }
  }

  return (
    <>
      <form
        onSubmit={(event) => void submit(event)}
        className="content-import-form"
      >
        <label htmlFor="content-import-files">Tệp dữ liệu</label>
        <p id="content-import-formats">
          {supportedFiles.join(", ")}. Có thể kèm <code>manifest.json</code> để
          lưu thông tin nguồn và giấy phép khi nhập dữ liệu.
        </p>
        <p id="content-import-limits">
          Tối đa 4 MiB mỗi tệp NDJSON, 64 KiB cho manifest và{" "}
          {CONTENT_IMPORT_RECORD_LIMIT.toLocaleString("vi-VN")} bản ghi mỗi
          lượt.
        </p>
        <input
          id="content-import-files"
          type="file"
          multiple
          accept=".ndjson,.json"
          aria-describedby="content-import-formats content-import-limits"
          disabled={Boolean(pending)}
          onChange={(event) => {
            setFiles(Array.from(event.currentTarget.files ?? []));
            setPreview(undefined);
            setError("");
          }}
        />
        <button type="submit" disabled={Boolean(pending) || files.length === 0}>
          Xem trước dữ liệu
        </button>
      </form>
      {pending === "preview" && (
        <p role="status">Đang kiểm tra dữ liệu tải lên...</p>
      )}
      {pending === "apply" && !run && (
        <p role="status">Đang kiểm tra lại tệp trước khi nhập...</p>
      )}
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
          <p role="status">Đã kiểm tra bản xem trước.</p>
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
              Biên nhận xác nhận nội dung nguồn từng được nhập. Bản ghi trong
              danh mục có thể đã được chỉnh sửa.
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
              Còn {preview.omittedDiagnostics.toLocaleString("vi-VN")} dòng
              không hiển thị trong bảng.
            </p>
          )}
          {preview.previewToken &&
            (tooLarge ? (
              <p>
                Lượt nhập trên web hỗ trợ tối đa{" "}
                {CONTENT_IMPORT_APPLY_RECORD_LIMIT} bản ghi và 8 MiB. Hãy chia
                nhỏ dữ liệu hoặc dùng CLI.
              </p>
            ) : (
              <div className="content-import-confirm">
                <p>
                  Chỉ thêm bản ghi mới. Các bản ghi đã nhập và các mục xung đột
                  sẽ được bỏ qua.
                </p>
                <button
                  type="button"
                  disabled={Boolean(pending) || run?.status === "RUNNING"}
                  onClick={() => void confirmImport()}
                >
                  {pending === "apply"
                    ? "Đang nhập dữ liệu..."
                    : "Xác nhận nhập dữ liệu"}
                </button>
              </div>
            ))}
          {preview.provenance && (
            <details>
              <summary>Thông tin nguồn và giấy phép</summary>
              <pre>{JSON.stringify(preview.provenance, null, 2)}</pre>
            </details>
          )}
        </section>
      )}
      {run && <ImportRunResult run={run} />}
      {runQuery.isError && (
        <p role="alert">
          {errorMessage(runQuery.error, "Không thể tải tiến độ nhập dữ liệu.")}
        </p>
      )}
    </>
  );
}

const statusLabels = {
  RUNNING: "Đang nhập",
  COMPLETED: "Đã hoàn tất",
  PARTIAL: "Đã lưu một phần",
  FAILED: "Nhập dữ liệu thất bại",
} satisfies Record<ContentImportRun["status"], string>;

function ImportRunResult({ run }: { run: ContentImportRun }) {
  const processed = run.imported + run.skipped + run.conflict;
  return (
    <section
      className="content-import-results"
      aria-labelledby="content-import-run-result"
    >
      <h2 id="content-import-run-result">Tiến độ nhập dữ liệu</h2>
      <p role="status">
        {statusLabels[run.status]} · {processed} / {run.total} bản ghi đã xử lý
      </p>
      <progress
        value={processed}
        max={run.total}
        aria-label="Số bản ghi đã xử lý"
      />
      <dl>
        <div>
          <dt>Đã lưu</dt>
          <dd>{run.imported}</dd>
        </div>
        <div>
          <dt>Đã nhập trước đó</dt>
          <dd>{run.skipped}</dd>
        </div>
        <div>
          <dt>Xung đột</dt>
          <dd>{run.conflict}</dd>
        </div>
        <div>
          <dt>Lỗi trong lô</dt>
          <dd>{run.failed}</dd>
        </div>
      </dl>
      {run.message && <p>{run.message}</p>}
      {run.diagnostics.length > 0 && (
        <ul>
          {run.diagnostics.map(({ file, line, message }) => (
            <li key={`${file}:${line}:${message}`}>
              {file}:{line} · {message}
            </li>
          ))}
        </ul>
      )}
      {run.omittedDiagnostics > 0 && (
        <p>Còn {run.omittedDiagnostics} dòng chi tiết không hiển thị.</p>
      )}
    </section>
  );
}
