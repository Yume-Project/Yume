# Data Model

Mô hình dữ liệu của hệ thống học tiếng Nhật. Tài liệu này phản ánh `apps/api/prisma/schema.prisma` và giải thích lý do đằng sau mỗi quyết định thiết kế.

## Tổng quan

Hệ thống gồm bốn nhóm bảng chính:

1. **Tài khoản** — người dùng, phiên đăng nhập, token xác minh
2. **Từ điển** — từ vựng, cách đọc, nghĩa, kanji
3. **Thông báo** — thông báo cho người dùng
4. **Học tập** — từ vựng yêu thích, ngữ pháp, flashcard

## Nhóm 1 — Tài khoản

### `users`

Bảng trung tâm. Mọi thứ khác đều gắn về đây.

| Cột                      | Kiểu           | Ghi chú                                          |
| ------------------------ | -------------- | ------------------------------------------------ |
| `id`                     | SERIAL         | Khóa chính                                       |
| `email`                  | TEXT UNIQUE    | Chuẩn hóa lowercase trước khi lưu                |
| `passwordHash`           | TEXT           | bcryptjs, không bao giờ trả về API               |
| `displayName`            | TEXT           | 1–50 ký tự                                       |
| `avatarKey`              | TEXT NULL      | Tên file trong `uploads/`, không phải URL đầy đủ |
| `role`                   | Role           | `USER` hoặc `ADMIN`                              |
| `status`                 | AccountStatus  | `ACTIVE` hoặc `LOCKED`                           |
| `emailVerifiedAt`        | TIMESTAMP NULL | NULL = chưa xác minh                             |
| `createdAt`, `updatedAt` | TIMESTAMP      |                                                  |

Hai enum: `Role` (hai giá trị) và `AccountStatus` (hai giá trị). Cố ý dùng enum thay vì bảng riêng — với hai giá trị cố định, một bảng join chỉ thêm phức tạp mà không thêm khả năng. Nếu sau này cần nhiều role hơn hoặc phân quyền theo hành động, chuyển thành bảng là một migration đơn giản.

`avatarKey` chỉ lưu tên file, không lưu URL. Khi deploy lên host có ổ đĩa tạm, đổi sang object storage chỉ cần đổi hàm sinh URL, không cần đụng database.

### `sessions`

Phiên đăng nhập. Lưu server-side để có thể thu hồi ngay lập tức.

| Cột         | Kiểu        | Ghi chú               |
| ----------- | ----------- | --------------------- |
| `id`        | SERIAL      |                       |
| `tokenHash` | TEXT UNIQUE | SHA-256 của token thô |
| `userId`    | INTEGER FK  | ON DELETE CASCADE     |
| `expiresAt` | TIMESTAMP   |                       |
| `createdAt` | TIMESTAMP   |                       |

Chỉ lưu hash, không lưu token thô. Token thô đi vào cookie `httpOnly`, không bao giờ vào database.

Index trên `userId` để khi khóa tài khoản, xóa được tất cả session của user bằng một câu lệnh.

### `verification_tokens`

Token dùng một lần cho xác minh email và đặt lại mật khẩu.

| Cột         | Kiểu           | Ghi chú                              |
| ----------- | -------------- | ------------------------------------ |
| `id`        | SERIAL         |                                      |
| `tokenHash` | TEXT UNIQUE    | SHA-256                              |
| `type`      | TokenType      | `EMAIL_VERIFY` hoặc `PASSWORD_RESET` |
| `userId`    | INTEGER FK     | ON DELETE CASCADE                    |
| `expiresAt` | TIMESTAMP      |                                      |
| `usedAt`    | TIMESTAMP NULL | NULL = chưa dùng                     |
| `createdAt` | TIMESTAMP      |                                      |

Cùng nguyên tắc với `sessions`: hash, không lưu token thô. `usedAt` để đảm bảo token chỉ dùng một lần — kiểm tra `usedAt IS NULL` trước khi chấp nhận.

## Nhóm 2 — Từ điển

Bốn thực thể: từ, cách đọc, nghĩa, kanji. Quan hệ nhiều-nhiều giữa từ và kanji qua bảng nối.

### `words`

Đơn vị tra cứu chính.

| Cột                      | Kiểu         | Ghi chú                           |
| ------------------------ | ------------ | --------------------------------- |
| `id`                     | SERIAL       |                                   |
| `text`                   | TEXT         | Cách viết chính (kanji hoặc kana) |
| `jlpt`                   | INTEGER NULL | 1–5, NULL nếu chưa xác định       |
| `createdAt`, `updatedAt` | TIMESTAMP    |                                   |

`text` **không unique**. Đồng âm khác nghĩa có thể trùng kana, và ngay cả kanji cũng có trường hợp trùng. Ràng buộc unique sẽ chặn dữ liệu hợp lệ; code xử lý tốt hơn.

`jlpt` thuộc về từ, không thuộc về nghĩa. Phần lớn từ có một cấp độ duy nhất.

Index trên `text` và `jlpt`.

### `readings`

Cách đọc của từ.

| Cột         | Kiểu       | Ghi chú           |
| ----------- | ---------- | ----------------- |
| `id`        | SERIAL     |                   |
| `wordId`    | INTEGER FK | ON DELETE CASCADE |
| `kana`      | TEXT       | Ví dụ `にほん`    |
| `isPrimary` | BOOLEAN    | Cách đọc chính    |

Ràng buộc `UNIQUE (wordId, kana)`. Một từ có thể có nhiều cách đọc, và có thể có nhiều cách đọc chính trong trường hợp hiếm — không ràng buộc `isPrimary`.

Index trên `kana` vì tìm kiếm theo cách đọc là một trong ba cách tra cứu chính.

### `senses`

Một nghĩa của từ.

| Cột            | Kiểu       | Ghi chú                             |
| -------------- | ---------- | ----------------------------------- |
| `id`           | SERIAL     |                                     |
| `wordId`       | INTEGER FK | ON DELETE CASCADE                   |
| `partOfSpeech` | TEXT[]     | Mã JMdict: `n`, `v1`, `adj-i`, v.v. |
| `position`     | INTEGER    | Thứ tự nghĩa                        |

`partOfSpeech` là mảng vì một nghĩa có thể vừa là noun vừa là verb. Dùng mảng thay vì enum vì JMdict có khoảng ba mươi mã và có thể thay đổi; enum sẽ phải migrate mỗi lần.

`position` giữ thứ tự nghĩa như trong nguồn dữ liệu.

### `glosses`

Bản dịch của một nghĩa.

| Cột       | Kiểu       | Ghi chú                     |
| --------- | ---------- | --------------------------- |
| `id`      | SERIAL     |                             |
| `senseId` | INTEGER FK | ON DELETE CASCADE           |
| `lang`    | TEXT       | ISO 639-1: `en`, `vi`, v.v. |
| `text`    | TEXT       | Nội dung, ví dụ `to open`   |

Thêm gloss tiếng Việt sau này chỉ là thêm row với `lang = 'vi'`. Không đổi schema.

### `kanji`

Ký tự Hán tự riêng lẻ.

| Cột                      | Kiểu         | Ghi chú                                    |
| ------------------------ | ------------ | ------------------------------------------ |
| `id`                     | SERIAL       |                                            |
| `character`              | TEXT UNIQUE  | Một ký tự duy nhất                         |
| `strokeCount`            | INTEGER NULL | Số nét                                     |
| `radical`                | TEXT NULL    | Bộ thủ                                     |
| `jlpt`                   | INTEGER NULL | Cấp độ của kanji (khác cấp của từ chứa nó) |
| `grade`                  | INTEGER NULL | Cấp học phổ thông Nhật                     |
| `createdAt`, `updatedAt` | TIMESTAMP    |                                            |

Tách khỏi `words` vì kanji có thuộc tính riêng (số nét, bộ thủ) và có thể học độc lập. Nếu gộp vào `words`, không có thực thể để gắn tiến độ học kanji.

### `word_kanji`

Bảng nối giữa từ và kanji.

| Cột        | Kiểu       | Ghi chú         |
| ---------- | ---------- | --------------- |
| `wordId`   | INTEGER FK |                 |
| `kanjiId`  | INTEGER FK |                 |
| `position` | INTEGER    | Vị trí trong từ |

Khóa chính tổng hợp `(wordId, position)`, không phải `(wordId, kanjiId)`. Lý do: một từ có thể dùng cùng một kanji nhiều lần, và khi đó cần phân biệt bằng vị trí.

Index trên `kanjiId` để tra cứu ngược: một kanji xuất hiện trong những từ nào.

## Nhóm 3 — Thông báo

### `notifications`

| Cột         | Kiểu           | Ghi chú                                  |
| ----------- | -------------- | ---------------------------------------- |
| `id`        | SERIAL         |                                          |
| `userId`    | INTEGER FK     | ON DELETE CASCADE                        |
| `type`      | TEXT           | Ví dụ `EMAIL_VERIFIED`, `ACCOUNT_LOCKED` |
| `payload`   | JSONB          | Nội dung tùy theo `type`                 |
| `readAt`    | TIMESTAMP NULL | NULL = chưa đọc                          |
| `createdAt` | TIMESTAMP      |                                          |

`type` là TEXT chứ không phải enum vì số loại thông báo sẽ tăng khi hệ thống mở rộng, và một enum cứng sẽ phải migrate mỗi lần thêm loại mới.

`payload` là JSONB vì mỗi loại thông báo cần dữ liệu khác nhau. Ví dụ:

- `EMAIL_VERIFIED` → `{ verifiedAt: "..." }`
- `ACCOUNT_LOCKED` → `{ reason: "..." }`

Index tổng hợp `(userId, readAt)` để câu truy vấn "đếm thông báo chưa đọc của user" chạy nhanh.

## Nhóm 4 — Học tập

### `favorite_words`

Từ vựng người dùng đã lưu.

| Cột         | Kiểu       | Ghi chú           |
| ----------- | ---------- | ----------------- |
| `id`        | SERIAL     |                   |
| `userId`    | INTEGER FK | ON DELETE CASCADE |
| `wordId`    | INTEGER FK | ON DELETE CASCADE |
| `createdAt` | TIMESTAMP  |                   |

Ràng buộc `UNIQUE (userId, wordId)` — không yêu thích cùng một từ hai lần.

### `grammars`

Cấu trúc ngữ pháp.

| Cột                      | Kiểu         | Ghi chú                        |
| ------------------------ | ------------ | ------------------------------ |
| `id`                     | SERIAL       |                                |
| `title`                  | TEXT         | Tên hiển thị, ví dụ `～ている` |
| `pattern`                | TEXT         | Cấu trúc, ví dụ `V-て + いる`  |
| `meaning`                | TEXT         | Giải thích                     |
| `jlpt`                   | INTEGER NULL |                                |
| `createdAt`, `updatedAt` | TIMESTAMP    |                                |

### `grammar_examples`

Ví dụ cho một cấu trúc ngữ pháp.

| Cột         | Kiểu       | Ghi chú            |
| ----------- | ---------- | ------------------ |
| `id`        | SERIAL     |                    |
| `grammarId` | INTEGER FK | ON DELETE CASCADE  |
| `japanese`  | TEXT       | Câu tiếng Nhật     |
| `reading`   | TEXT NULL  | Cách đọc bằng kana |
| `english`   | TEXT       | Bản dịch           |
| `position`  | INTEGER    | Thứ tự             |

### `flashcard_decks`

Bộ flashcard của người dùng.

| Cột                      | Kiểu       | Ghi chú           |
| ------------------------ | ---------- | ----------------- |
| `id`                     | SERIAL     |                   |
| `userId`                 | INTEGER FK | ON DELETE CASCADE |
| `name`                   | TEXT       |                   |
| `description`            | TEXT NULL  |                   |
| `createdAt`, `updatedAt` | TIMESTAMP  |                   |

### `flashcards`

Thẻ trong một bộ.

| Cột                      | Kiểu       | Ghi chú           |
| ------------------------ | ---------- | ----------------- |
| `id`                     | SERIAL     |                   |
| `deckId`                 | INTEGER FK | ON DELETE CASCADE |
| `front`                  | TEXT       | Mặt trước         |
| `back`                   | TEXT       | Mặt sau           |
| `position`               | INTEGER    | Thứ tự trong bộ   |
| `createdAt`, `updatedAt` | TIMESTAMP  |                   |

## Chiến lược tìm kiếm

Người dùng tra cứu theo ba cách:

**Theo cách viết** — `words.text LIKE '%q%'`. Index thường trên `text` đủ cho giai đoạn đầu.

**Theo cách đọc** — join `words` với `readings`, tìm trên `readings.kana`. Index trên `kana`.

**Theo nghĩa** — join `words → senses → glosses`, tìm trên `glosses.text` với `lang = 'en'`. Index trên `glosses.text`.

Khi dataset đạt khoảng 200.000 từ (kích thước của JMdict), cân nhắc `pg_trgm` hoặc `tsvector` cho cả ba trường hợp. Ở quy mô đồ án, `LIKE` là đủ.

## Nguồn dữ liệu

Hai nguồn, cùng license EDRDG:

- **jmdict-simplified** — JMdict dạng JSON. Cung cấp dữ liệu cho `words`, `readings`, `senses`, `glosses`.
- **kanjidic2** — dạng JSON. Cung cấp dữ liệu cho `kanji`.

Dữ liệu thô không commit vào Git — file JSON của JMdict nặng hàng chục MB. Import qua script seed, không qua migration.

## Bulk import learning content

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

## Admin import preview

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

Before releasing schema-dependent web apply code, run
`pnpm --filter api exec prisma migrate deploy` to create the import-run table. The run stores counts, bounded diagnostics, and
the supplied provenance, while uploaded files are removed after the request.
The web path runs within the request. Use the CLI for larger or long-running
imports.

## Administrative content history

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

## Paginated learner catalogs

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
