# YUME

Ứng dụng web hỗ trợ học tiếng Nhật toàn diện: từ điển, từ vựng, kanji, ngữ pháp và flashcard.

**Ứng dụng đang hoạt động:** [yume.quangdung.dev](https://yume.quangdung.dev).

## Tech Stack

**Frontend**

- React + TypeScript + Vite
- React Router
- TanStack Query

**Backend**

- Node.js + Express 5
- TypeScript
- Prisma 7 + PostgreSQL 17
- Helmet

**Shared**

- Zod (Schema dùng chung giữa web và api)

**Testing & Tooling**

- Vitest, Supertest
- oxlint, oxfmt
- GitHub Actions CI

**Dev Services**

- PostgreSQL 17 (Docker)
- Mailpit (SMTP local cho email)

## Yêu cầu môi trường

- Node.js 24
- pnpm (xem trường `packageManager` trong `package.json`)
- Docker + Docker Compose

Kiểm tra môi trường:

```bash
node --version
pnpm --version
docker compose version
```

## 🛠 Hướng dẫn Cài đặt & Khởi chạy

### 1. Cài đặt lần đầu (Chỉ chạy 1 lần duy nhất)

Khi mới clone dự án về máy, cần chạy các lệnh sau để thiết lập môi trường:

```bash
# Cài dependencies
pnpm install

# Tạo file môi trường
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env

# Khởi động Database & Mailpit
docker compose up -d

# Tạo bảng trong Database (Migration)
pnpm db:migrate

# Nạp dữ liệu mẫu (Seed Data: 2 users, 20 từ vựng)
pnpm db:seed
```

### 2. Chạy lại nhiều lần

Sau khi đã cài đặt xong ở bước 1, mỗi lần muốn code, cần chạy:

```bash
# Đảm bảo Docker đang chạy (nếu máy đã khởi động lại)
docker compose up -d

# Chạy song song cả Web và API
pnpm dev
```

**Các đường dẫn truy cập:**

| Dịch vụ    | URL                              |
| ---------- | -------------------------------- |
| Web App    | http://localhost:5173            |
| API Health | http://localhost:3000/api/health |
| Mailpit UI | http://localhost:8025            |

Web dùng đường dẫn tương đối `/api` và `/uploads`. Khi chạy Vite,
`API_PROXY_TARGET` trong `apps/web/.env` là địa chỉ backend. Đặt
`WEB_BASE_URL` trong `apps/api/.env` theo URL người dùng mở trên trình duyệt
để cấu hình CORS và tạo liên kết xác minh. Email xác minh cần thêm
`SMTP_HOST`, `SMTP_PORT` và `SMTP_FROM` khi dùng SMTP/Mailpit cục bộ.

Email mặc định dùng SMTP ở môi trường phát triển và Mailjet HTTPS API khi
`NODE_ENV=production`. Có thể chọn rõ bằng `EMAIL_PROVIDER=smtp` hoặc
`EMAIL_PROVIDER=mailjet`; cấu hình sai hoặc lỗi gửi không tự chuyển nhà cung cấp.
Với Mailjet, đặt `MAILJET_API_KEY`, `MAILJET_API_SECRET`,
`MAILJET_SENDER_EMAIL` trong hosting secrets và `WEB_BASE_URL` là URL HTTPS
công khai của Yume. Địa chỉ gửi phải được Mailjet xác minh; tên hiển thị là
**Yume**. SMTP chỉ cần cho phát triển cục bộ khi dùng Mailjet trên production.

Có thể dùng chung tài khoản Mailjet và địa chỉ gửi đã xác minh với ứng dụng
khác; các ứng dụng dùng chung hạn mức gửi. Khóa và secret không được đặt trong
biến frontend hoặc commit vào Git. Mailjet không được thử gửi lại tự động;
người dùng vẫn áp dụng thời hạn liên kết 30 phút và cooldown xác minh hiện có.

`/api/health` kiểm tra API có phản hồi và không truy vấn cơ sở dữ liệu. Đặt
`HEALTH_LOG_ENABLED=true` để ghi trạng thái HTTP và thời gian xử lý mỗi lần
kiểm tra. Log khởi động ghi cổng lắng nghe và mã commit nếu có
`RENDER_GIT_COMMIT` hoặc `GIT_COMMIT_SHA`.

`/api/ready` kiểm tra PostgreSQL, trả `200 {"status":"ready"}` hoặc
`503` với trạng thái `unavailable` / `draining`. Probe dùng pool riêng tối đa
một kết nối, chia sẻ probe đang chạy giữa các yêu cầu đồng thời, giới hạn kết
nối và truy vấn mỗi bước 2 giây. Dự trù thêm một kết nối database cho mỗi
instance. Health và readiness đều chạy trước middleware phiên đăng nhập.

SIGTERM/SIGINT dừng nhận kết nối mới, từ chối yêu cầu mới trên kết nối đang có,
chờ yêu cầu đang xử lý kết thúc rồi ngắt Prisma và pool readiness.
`SHUTDOWN_TIMEOUT_MS` mặc định 10000 (cho phép 100–30000); quá hạn sẽ đóng kết
nối và thoát với mã 1. Đặt thời gian này thấp hơn thời hạn dừng của nền tảng.
Import bị ngắt vẫn có thể tiếp tục bằng receipt và tải lại tệp như mô tả bên dưới.
Pool ứng dụng giới hạn chờ kết nối 5 giây; transaction chờ bắt đầu tối đa 5 giây.
Các giới hạn này giúp tránh chờ vô hạn và tăng thời gian cho kết nối lạnh,
nhưng không bảo đảm database luôn sẵn sàng. Docker dùng `/api/health` cho
liveness để không giữ Neon hoạt động khi ứng dụng không có người dùng.
Readiness có thể trả `503` khi Neon khởi động lại sau thời gian nhàn rỗi:
kết nối mới có thể vượt giới hạn 2 giây dù VM còn đủ tài nguyên. Điều chỉnh
timeout được hoãn sang một thay đổi riêng; cấu hình hiện tại chưa thay đổi.

_Lưu ý: Nếu bạn có thay đổi cấu trúc Database (sửa file `schema.prisma`), hãy nhớ chạy `pnpm db:migrate` lại._

---

## Kiểm tra bản Docker

```bash
docker build -t yume:local .
bash scripts/smoke-docker.sh yume:local
```

Image phục vụ Web và API trên cùng cổng `3000` (có thể đổi bằng `PORT`).
Khi chạy với dữ liệu thật, truyền `DATABASE_URL` trỏ đến PostgreSQL mà container
có thể kết nối và chạy Prisma migrations trước khi khởi động. Đặt
`WEB_BASE_URL` theo địa chỉ công khai để tạo liên kết xác minh.

## Deployment

Yume is live at **https://yume.quangdung.dev** on the existing Azure VM.
Cloudflare Tunnel carries HTTPS traffic to Nginx, which serves React and proxies
relative `/api` and `/uploads` requests to Express. PostgreSQL remains on Neon;
production email uses Mailjet. DevMind shares the VM through a separate Compose
project, network and secrets.

CI checks the app and Docker images. After successful CI on `main`, the **Images**
workflow publishes the API and web images to GHCR. Deployment is a separate,
manual **Azure deploy** workflow on `main`, using approved API/web `@sha256`
digests and the `production` environment. It validates the checked source,
deploys on the existing VM, verifies public routing, and rolls back on failed
public verification. A merge does not automatically deploy to the VM.

Runtime secrets stay in `/etc/yume`; release files and durable uploads are under
`/srv/yume`, with avatars in `/srv/yume/data/uploads`. Never commit their real
values. Apply required Prisma migrations before releasing schema-dependent code;
the Azure cutover itself required no migration.

Northflank is paused as the rollback service. Before reopening it for writes,
sync current Azure uploads back and preserve a single active writer. See the
English [operations guide](deploy/azure/README.md) for deployment/recovery
procedures and the [resource and cost review](deploy/azure/COSTS.md) for planning
context. Do not rerun infrastructure bootstrap for a routine release.

## Kiểm tra trước khi commit (Bắt buộc)

Trước khi tạo Pull Request, luôn chạy 2 lệnh sau để đảm bảo code không làm hỏng CI:

```bash
pnpm format
pnpm check
```

_(Lệnh `pnpm check` sẽ chạy: format check, lint, typecheck, test và build)._

## Scripts có sẵn

| Lệnh               | Mô tả                               |
| ------------------ | ----------------------------------- |
| `pnpm dev`         | Chạy web và api song song           |
| `pnpm build`       | Build production cho tất cả package |
| `pnpm test`        | Chạy test                           |
| `pnpm lint`        | Chạy oxlint                         |
| `pnpm typecheck`   | Kiểm tra TypeScript                 |
| `pnpm format`      | Format code bằng oxfmt              |
| `pnpm check`       | Chạy toàn bộ kiểm tra (giống CI)    |
| `pnpm db:up`       | Khởi động PostgreSQL                |
| `pnpm db:migrate`  | Tạo và áp dụng migration mới        |
| `pnpm db:generate` | Sinh Prisma Client                  |
| `pnpm db:seed`     | Nạp dữ liệu mẫu                     |

## Cấu trúc Repository

```text
apps/
  web/       # React + Vite frontend
  api/       # Express + Prisma backend
packages/
  shared/    # Zod schemas và TypeScript types dùng chung
docs/        # Tài liệu thiết kế hệ thống
```

Chi tiết mô hình dữ liệu: xem [docs/data-model.md](./docs/data-model.md).
Quy trình làm việc nhóm: xem [CONTRIBUTING.md](./CONTRIBUTING.md).

## Phạm vi Dự án (Scope)

Hệ thống tập trung vào các **Tính năng cốt lõi (Core Features)**:

- **Tài khoản:** Đăng ký, Đăng nhập, Phân quyền, Hồ sơ cá nhân, Avatar, Đổi mật khẩu.
- **Tương tác:** Hệ thống thông báo (Notifications).
- **Quản trị (Admin):** Quản lý danh sách người dùng, khóa/mở khóa tài khoản.
- **Học tập:** Tra cứu Từ vựng, Kanji, Ngữ pháp, Hệ thống Flashcard.

## License

Mã nguồn phát triển cho mục đích học tập.

Dữ liệu từ điển (khi được import) lấy từ hai nguồn thuộc Electronic Dictionary Research and Development Group (EDRDG):

- [JMdict](https://www.edrdg.org/jmdict/j_jmdict.html) — từ điển Nhật–Anh
- [KANJIDIC2](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project) — từ điển Hán tự

License của EDRDG cho phép sử dụng, sao chép và phân phối lại, kể cả cho mục đích thương mại, với điều kiện phải ghi công EDRDG trong tài liệu sản phẩm.

### Manually smoke-test production

Set the GitHub Actions repository variable `YUME_PRODUCTION_URL` to the deployed HTTPS origin. After the workflow is on `main`, open **Actions → Production smoke test → Run workflow**. It checks public grammar search, detail, and a translated example using the seeded pattern `〜は〜です`. The workflow runs independently of CI and deployment. Failed browser runs upload screenshots and traces for seven days.

To run the same check locally:

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
YUME_PRODUCTION_URL=https://yume.quangdung.dev pnpm smoke:production
```

### Bulk import learning content

Prepare a folder with five UTF-8 NDJSON files. Each line contains one object. Use an empty file for a content type you want to omit. Keep source and license information in a separate manifest for review.

Every object needs a stable `sourceId` (up to 200 characters). Use `"N1"` through `"N5"` or `null` for `jlpt`. Supply optional values as `null` and empty collections as `[]`.

| File                | Fields besides `sourceId`                                                                     |
| ------------------- | --------------------------------------------------------------------------------------------- |
| `kanji.ndjson`      | `character`, `strokeCount`, `radical`, `jlpt`, `grade`                                        |
| `vocabulary.ndjson` | `text`, `jlpt`, `readings: [{ kana, isPrimary }]`, `senses: [{ partOfSpeech, glosses }]`      |
| `grammar.ndjson`    | `title`, `pattern`, `meaning`, `jlpt`, `examples: [{ japanese, reading, vietnamese }]`        |
| `reading.ndjson`    | `title`, `content`, `translation`, `jlpt`, `questions: [{ question, options, correctIndex }]` |
| `flashcards.ndjson` | `name`, `description`, `cards: [{ sourceId, front, back }]`                                   |

Vocabulary requires distinct readings with exactly one primary reading. Each sense has a string array for parts of speech and at least one Vietnamese gloss string. Each quiz question needs four distinct options and a zero-based correct answer index. Card IDs must be unique within a deck. Each line can be up to 2 MiB.

```sh
pnpm db:generate
pnpm db:import-content /absolute/path/to/pilot
```

Validation reports file names and line numbers and requires no database connection. For a local or staging import, configure `DATABASE_URL` in `apps/api/.env` or the environment, then run:

```sh
pnpm --filter api exec prisma migrate deploy
pnpm db:import-content /absolute/path/to/pilot --apply
```

Keep the files fixed during the import. The importer validates them before writing and commits batches of 25 records. Rerun the same input after interruption to skip committed IDs. The importer reports changed records under the same source ID and existing content with the same Kanji character, vocabulary text, grammar pattern, reading title, or shared deck name as conflicts. It leaves those records for review and exits with status 1 if any conflict or validation error occurs. Earlier successful batches remain committed. Content is inserted only, and decks are shared and have no user owner. Use the same validation and apply commands for the full dataset after reviewing the pilot.

### Admin import preview

Administrators can open **Nhập dữ liệu** from the admin dashboard. Upload any
subset of the five canonical NDJSON files above and optionally one
`manifest.json` containing source and license details. Each NDJSON file is
limited to 4 MiB, each line to 2 MiB, the manifest to 64 KiB, and the upload to
10,000 records across all files. Split larger uploads or use the CLI.

The preview checks UTF-8, record shapes, duplicate source IDs and content keys,
existing records, and import receipts. Counts include all diagnostics, and the
response displays up to 100 line-level details. A matching receipt confirms
that the same source payload was imported previously. A later edit or deletion
of its catalog record remains in effect. Preview does not change catalog rows
or receipts.

The server stages uploads in private temporary storage and removes them after
the request. A structurally valid upload receives a signed reference that
binds the admin account, file names, exact file bytes, and expiry time.
The reference expires after 15 minutes. If
`CONTENT_IMPORT_PREVIEW_SECRET` is unset, app restarts invalidate references.
Set that optional variable to a shared random secret of at least 32 bytes if
references must survive restarts or cross app instances.

After reviewing the counts, choose **Xác nhận nhập dữ liệu**. The web apply
limit is 500 records and 8 MiB of files per attempt. Larger imports can use the
CLI. The server verifies the same files, checks conflicts again, and inserts
only new records. It commits at most 25 records per transaction with their
receipts and progress, with a 40-second processing budget after validation.
A rolled-back batch can be retried. Preview the original files again if the
reference expires, then retry to skip records already committed. Reloading the
same browser tab restores the latest run for the signed-in administrator.

Before releasing web apply, run `prisma migrate deploy` as described above to
create the import-run table. The run stores counts, bounded diagnostics, and
the supplied provenance, while uploaded files are removed after the request.
The web path runs within the request. Use the CLI for larger or long-running
imports.

### Administrative content history

Administrators can open **Lịch sử quản trị** from the dashboard at
`/admin/audit-logs`. History covers successful Grammar bulk JLPT changes,
Kanji bulk JLPT/grade changes, Vocabulary and Reading bulk JLPT changes, and their bulk
deletions from deployment onward. Vocabulary JLPT history uses displayed N1–N5
numbering, including cleared classifications. Kanji grade history retains raw
KANJIDIC2 codes. Deletion history retains labels and affected dependency counts;
Kanji deletion preserves vocabulary and Vocabulary deletion preserves Kanji.
Favorite-protected or stale actions create no audit record. Filters support
action, administrator ID, and inclusive UTC calendar dates, with 20 records per
page. Historical actions and other administrative writes are not backfilled.

Apply `20261205000000_add_admin_audit_logs` with the production
`prisma migrate deploy` command above before releasing this code. Each audit
record commits in the same transaction as the catalog change; an audit write
failure rolls the action back. Records retain administrator IDs and reviewed
changes without foreign keys, so later account or content deletion preserves
history. The application exposes no audit edit or delete endpoint.

The Vocabulary and Reading audit extensions require no additional migration.
Reading deletion history retains passage titles and question counts. Actions
blocked by learner-result protection create no audit record.

Shared Flashcard deck bulk deletions also write atomic audit records containing
deck IDs, names, and card counts. Only ownerless SHARED decks are eligible;
personal decks remain protected. Stale or ineligible selections create no audit
record. This extension requires no additional migration.

Web import audit records one `WEB_IMPORT_BATCH` entry per committed batch,
including administrator, run ID, one-based batch number, content types, and
imported/skipped/conflict counts for that batch. The audit entry commits with
content rows, receipts, and progress; audit failure rolls the batch back. Earlier
committed batches remain after interruption. Retry creates a new run and records
skipped receipts as skipped outcomes, not new inserts. No entry is written for
preview, validation rejection, or a rolled-back batch. Audit history is batch
history, not a run completion signal; consult import progress for overall status.
CLI imports remain outside this authenticated audit coverage. No new migration
is required.

Grammar single-item creation, editing, and deletion are also audited atomically.
Edit history retains before/after content and examples; creation/deletion history
retains content snapshots and example counts. Snapshot translations use the
Vietnamese field name. History preserves its records after content deletion;
rejected actions do not create records. Audit failures roll back the action.
This extension requires no migration.

Kanji single-item creation, editing, and deletion also write atomic audit records.
History includes before/after character, JLPT, stroke count, radical, and grade;
deletion records include the number of removed vocabulary links. Vocabulary
records remain intact. This extension requires no migration.

Vocabulary single-item creation, editing, and deletion also write atomic audit
records. Before/after snapshots include readings and senses/glosses in all stored
languages, with displayed N1–N5 JLPT values. Deletion records include dependency
and favorite counts. Existing single-item deletion still cascades favorites;
this audit extension does not add bulk deletion's favorites protection. Audit
failures roll back content and cascades. No migration is required.

### Request protection

Browser writes validate Origin and Fetch Metadata against `WEB_BASE_URL`; clients without these browser headers still require normal authentication. Configure `TRUST_PROXY_HOPS` for the exact number of trusted reverse proxies (1 for the current Nginx-to-Express production path, 0 locally). Do not expose an origin through a shorter proxy path with a larger trust value.

Authentication uses per-instance IP limits: 20 login attempts per 15 minutes, 5 registrations per hour, 10 verification requests per hour, and 10 password changes per 15 minutes. HTTP 429 includes rate-limit and retry headers. Verification email creation also has a database-coordinated 60-second account cooldown, returning the same generic 202 response. Move IP limiting to a shared store before scaling to multiple instances.

### Paginated learner catalogs

Public `GET /api/reading` accepts `page` (default 1), `jlpt` (1–5), and
`includeExcerpt=true`. Responses retain `passages` and add `total`, `page`,
and `pageSize` (20). Filtering runs before paging.

Authenticated `GET /api/flashcards/decks` accepts `page`, `keyword` (up to 120
characters, literal case-insensitive substring), and optional `visibility`
(`SHARED` or `PERSONAL`). Responses retain `decks` and add the same pagination
metadata, with 20 decks per page. Ownership checks still restrict personal decks.
`canBulkDelete` identifies ownerless shared decks; deletion still requires an
administrator and its signed preview/apply flow.

Deck detail and learner-only `/api/flashcards/decks/:id/learning` accept `page`
and return at most 50 cards, with `total`, `page`, and `pageSize` alongside
`deck`. Study mode explicitly fetches all pages before starting and offers retry
when a page fails or counts/IDs reveal a changed deck. Study still holds the
complete card set in browser memory. Separate page requests do not form one
database snapshot during concurrent editing.

`GET /api/kanji/:id?page=1` retains `kanji.words`, pages distinct related Words
in text/ID order (20 per page), and adds pagination metadata alongside `kanji`.
A word with repeated Kanji links appears once. The learner pages provide
navigation and recover if deletion removes the final page. Invalid page values
return 400. Run the PostgreSQL boundary checks against a disposable database:
`BOUNDED_READ_DB_TEST=1 pnpm --filter api test tests/bounded-reads-postgres.test.ts`.
