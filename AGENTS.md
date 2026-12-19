# Yume project instructions

## Project

Yume is a Vietnamese-language Japanese learning application. `Yume-Project/Yume` is a fork of `LiLQD/japanese-learning-site`. Check [HANDOFF.md](HANDOFF.md) for the latest session state and [README.md](README.md) for local setup and deployment.

- `apps/web` contains the React 19, TypeScript, Vite, React Router, and TanStack Query frontend.
- `apps/api` contains the Node.js 24, Express 5, TypeScript, and Prisma 7 API. PostgreSQL 17 and Mailpit run through Docker Compose for local development.
- `packages/shared` contains shared API types and Zod schemas.
- The root `package.json` pins pnpm. Formatting uses oxfmt, linting and type checks use oxlint, and API tests use Vitest and Supertest.

Inspect the manifests and implementation before relying on documented versions or behavior.

## Development workflow

1. **Inspect first.** Read the relevant implementation, tests, configuration, and documentation before proposing a patch.
2. **Work one small slice at a time.** Explain the intended change and wait for explicit approval before editing. An approved patch authorizes work within that scope.
3. **Preserve behavior unless the user approves a change.** Keep API response shapes and status codes, session and role checks, data persistence, search order, and pagination. Keep strict TypeScript and validate input at trust boundaries.
4. **Preserve unrelated work.** Start each code patch on a dedicated branch from the latest `origin/main`. Use a separate checkout if needed to keep local drafts and worktree changes safe.
5. **Verify the patch.** Run `pnpm check` from the repository root. Generate the Prisma client with `pnpm db:generate` first when needed. Run focused tests for risky behavior and use a browser to verify UI changes at relevant viewport sizes. Report checks that could not run.
6. **Open a PR for review.** Stage only the approved patch files, create a Conventional Commit, push, and open the PR against `main`. Monitor CI. The user reviews and merges.
7. **Clean up after merge.** Verify the merge and confirm the local and remote feature branch tips contain only reviewed work. Fast-forward local `main` and remove the merged feature branch where it still exists.

## UI conventions

- Use the shared `Navbar` for pages that need site navigation. The approved Modern Japanese Editorial references supply typography, spacing, paper backgrounds and vermilion accents. Brand: ゆ yume. Use Be Vietnam Pro, Source Serif 4, Noto Sans JP and Noto Serif JP selectively; favor thin separators and compact layouts.
- Use real API data in the UI. Preserve existing user and admin flows during layout changes. Keep admin actions clearly labeled and preserve delete confirmation.
- Avoid changing adjacent pages, database models, or deployment settings as part of an unrelated UI patch.

## Deployment

- The production Docker image serves React and Express from the same origin. Browser API and upload URLs use relative `/api` and `/uploads` paths. Local Vite uses `API_PROXY_TARGET` from `apps/web/.env`.
- GitHub Actions checks the app and smoke-tests the Docker image. Successful runs on `main` request a Render deployment for the checked commit. Render hosts the container and Neon hosts PostgreSQL.
- Apply production schema changes with `prisma migrate deploy` before releasing code that depends on them. Follow the README for environment variables and live checks. Keep real values in private environment files or hosting secrets.

Project-local skills live under `.agents/skills/`. Apply the relevant React, Express, or testing skill when it fits the approved slice.

## Editorial migration verification policy

This owner-approved policy supersedes earlier blanket testing restrictions and the general full-check/browser requirements for the editorial migration, including PR #74 and all six migration PRs. The six-PR roadmap and manual merge workflow are unchanged.

- Before every push, run formatting, linting, type checking, and `git diff --check`.
- Run the production build after substantial frontend changes.
- Run existing targeted tests for changes to behavior, authentication, permissions, fetching, search, pagination, or learning logic.
- Add or update regression tests for meaningful behavior changes or confirmed bugs.
- Avoid repeatedly running the full local suite for visual/CSS-only work.
- Preserve existing CI and monitor each pushed head. Investigate application failures, fixture issues, and infrastructure failures separately. Retry transient infrastructure failures reasonably without lengthy unrelated troubleshooting.
- Never weaken tests or disable CI to obtain passing status.
- Do not introduce visual regression infrastructure, exhaustive screenshot matrices, or unnecessary testing frameworks. The owner reviews visual quality and usability on localhost.
- Report precisely which checks passed, failed, or could not run; keep verification proportional to scope and risk.
