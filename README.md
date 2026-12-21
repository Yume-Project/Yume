# Yume

Yume is a Japanese learning application for Vietnamese speakers. It brings
dictionary lookup, grammar reference, reading practice and flashcards into one
workspace, with tools for administrators to maintain the learning catalog.

**Live application:** [yume.quangdung.dev](https://yume.quangdung.dev)

## Features

- **Dictionary:** search vocabulary by spelling, reading or meaning; explore
  kanji and linked vocabulary, and filter content by JLPT level.
- **Learning:** study shared or personal flashcard decks, save favorite words,
  and complete reading exercises with saved results.
- **Accounts:** email verification, profiles, avatars, password changes and
  notifications, with separate learner and administrator permissions.
- **Catalog administration:** edit learning content, review data quality,
  preview bulk changes and deletions, and inspect administrative audit history.
- **Content import:** validate structured learning datasets before writing;
  resume interrupted imports without inserting the same source records again.

## Tech stack

| Area       | Technologies                                                |
| ---------- | ----------------------------------------------------------- |
| Frontend   | React 19, TypeScript, Vite, React Router, TanStack Query    |
| API        | Node.js 24, Express 5, TypeScript, Zod, Helmet              |
| Data       | PostgreSQL 17, Prisma 7; Neon in production; Redis sessions |
| Email      | Mailpit/SMTP locally; Mailjet HTTPS API in production       |
| Testing    | Vitest, Supertest, Playwright, Bruno                        |
| Tooling    | pnpm, oxlint, oxfmt, GitHub Actions                         |
| Deployment | Azure VM, Docker Compose, Nginx, Cloudflare Tunnel, GHCR    |

## Architecture

```mermaid
flowchart LR
    Browser[Browser] -->|HTTPS| Edge[Cloudflare edge]
    Edge -->|Encrypted tunnel| Tunnel
    subgraph VM[Azure VM · Yume services]
        Tunnel[cloudflared] --> Nginx[Nginx · React assets]
        Nginx -->|/api and /uploads| API[Express API]
        API --> Uploads[Persistent avatar files]
    end
    API -->|TLS| DB[(Neon PostgreSQL)]
    API -->|TLS| Redis[(Shared Upstash Redis)]
    API -->|HTTPS| Mail[Mailjet]
```

- **Shared contracts:** `packages/shared` supplies API types and Zod schemas to
  both apps. The frontend uses relative `/api` and `/uploads` URLs; Vite proxies
  them locally and Nginx routes them in production.
- **Server-side access control:** opaque HttpOnly cookies reference expiring,
  revocable Redis sessions stored by token hash. PostgreSQL remains authoritative
  for users, roles and account status. Administrator checks run in the API;
  browser writes also validate Origin and Fetch Metadata.
- **Transactional content changes:** supported admin mutations commit their audit
  record with the content change. Bulk deletion uses preview/apply confirmation;
  imports use source IDs and receipts to support safe retries.
- **Bounded reads:** learner catalogs use paginated API responses. Flashcard study
  mode loads all card pages before a session; this keeps browsing responses small
  while retaining the complete study set in browser memory.

## Local setup

### Prerequisites

- Node.js 24 and the pnpm version pinned in [`package.json`](package.json).
- Docker with Compose v2, including support for the checked-in `!override` tag.

### Run the application

From the repository root:

```sh
pnpm install --frozen-lockfile
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
docker compose up -d
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

The seed supplies local sample accounts and vocabulary. Use a development
database; never run seed or development migration commands against production.

| Service       | Local address         |
| ------------- | --------------------- |
| Web           | http://localhost:5173 |
| API           | http://localhost:3000 |
| PostgreSQL    | `localhost:5433`      |
| Redis         | `localhost:6379`      |
| Mailpit inbox | http://localhost:8025 |

For later sessions, run `docker compose up -d` and `pnpm dev`.

### Configuration

The checked-in environment examples contain local defaults. Compose loads
[`compose.override.yaml`](compose.override.yaml) automatically to map PostgreSQL
from host port 5433 to container port 5432.

| Setting            | Purpose                                                   |
| ------------------ | --------------------------------------------------------- |
| `DATABASE_URL`     | PostgreSQL connection used by Prisma and readiness checks |
| `REDIS_URL`        | Redis connection used by authenticated sessions           |
| `WEB_BASE_URL`     | Browser origin for request protection and email links     |
| `API_PROXY_TARGET` | Vite proxy destination, configured in `apps/web/.env`     |
| `EMAIL_PROVIDER`   | `smtp` locally or `mailjet` for production delivery       |

Keep real credentials in ignored environment files or hosting secrets. Provider
settings, trusted proxy configuration and recovery procedures are documented in
the [operations guide](deploy/azure/README.md).

## API overview

| Method | Endpoint                                                               | Purpose                                  |
| ------ | ---------------------------------------------------------------------- | ---------------------------------------- |
| `POST` | `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`            | Account and session lifecycle            |
| `GET`  | `/api/auth/me`                                                         | Current authenticated user               |
| `GET`  | `/api/words`, `/api/kanji`, `/api/grammar`                             | Search and browse reference content      |
| `GET`  | `/api/reading`                                                         | Browse reading passages                  |
| `POST` | `/api/reading/submit`                                                  | Submit authenticated reading answers     |
| `GET`  | `/api/flashcards/decks`                                                | Browse accessible flashcard decks        |
| `POST` | `/api/admin/content-import/preview`, `/api/admin/content-import/apply` | Validate and apply administrator imports |
| `GET`  | `/api/admin/audit-logs`                                                | Paginated administrative history         |
| `GET`  | `/api/health`, `/api/ready`                                            | API liveness and PostgreSQL readiness    |

Reference catalogs support guest access; personal learning data requires a
session, and catalog writes require an administrator. See the
[Bruno collection](tests/bruno/README.md) for request examples and the
[data model](docs/data-model.md) for pagination and import contracts.

## Testing

```sh
pnpm check                  # Formatting, lint, types, unit/API tests and builds
pnpm exec playwright install chromium
pnpm test:web               # Desktop and mobile browser regressions
```

Run `pnpm db:generate` first on a fresh checkout. Database-gated tests require a
disposable PostgreSQL database; CI runs them alongside browser and Docker
integration tests. The [Bruno suite](tests/bruno/README.md) also mutates test data
and must run in an isolated environment.

The Docker and Nginx harnesses cover routing, authentication, uploads, persistence
and deployment recovery. Commands for those checks and optional production smoke
tests are in the [operations guide](deploy/azure/README.md#verification-and-portability).

## Deployment

Production runs on an Azure VM. Cloudflare provides public HTTPS and the tunnel;
Nginx serves the frontend and forwards API traffic to Express. PostgreSQL and
email remain external services. The VM also hosts an independently configured
application, with separate Compose resources and secrets.

After successful CI on `main`, the **Images** workflow publishes API and web
images to GHCR. **Azure deploy** is dispatched manually on `main` with approved
immutable digests and the protected `production` environment. It verifies the
release and rolls back on failed public verification. Merging does not deploy
the VM automatically.

The [operations guide](deploy/azure/README.md) covers migrations, private runtime
configuration, durable uploads and rollback. Before reopening the paused
Northflank rollback service for writes, synchronize current uploads and preserve
a single active writer. Never commit production secrets or rerun infrastructure
bootstrap for a routine release.

## Project structure

```text
apps/web/           React interface and client data fetching
apps/api/           Express routes, services, Prisma schema and migrations
packages/shared/    Shared API types and validation schemas
tests/              Browser, API collection and deployment checks
deploy/azure/       Container routing, release and recovery procedures
```

## Documentation

- [Data model, content imports and audit history](docs/data-model.md)
- [API collection and integration test instructions](tests/bruno/README.md)
- [Azure operations and recovery](deploy/azure/README.md)
- [Deployment verification record](deploy/azure/VERIFICATION.md)
- [Contribution workflow](CONTRIBUTING.md)

## Data attribution

Yume is an educational project. Dictionary datasets include
[JMdict](https://www.edrdg.org/jmdict/j_jmdict.html) and
[KANJIDIC2](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project), published by the
Electronic Dictionary Research and Development Group (EDRDG). Retain EDRDG
attribution and follow the dataset license terms when redistributing data.
