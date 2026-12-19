# Yume editorial migration

The approved Modern Japanese Editorial direction replaces the former blue homepage reference. Brand: ゆ yume.; paper #F8F7F4, ink #262522, vermilion #B63E32, separators #E6E2DB, success #527563. Use Be Vietnam Pro for UI, Source Serif 4 for Vietnamese editorial headings, Noto Sans JP for Japanese body, and Noto Serif JP for prominent entries. Favor lists, separators and practical whitespace. No decorative imagery, gradients or shadows.

## Delivery sequence

1. `feat/editorial-foundation`: foundation, navigation, public homepage, vocabulary including editors — visual approval checkpoint.
2. `feat/editorial-auth`: authentication, profile, verification resend and email.
3. `feat/editorial-dictionary`: Kanji and grammar; display formatting corrections only.
4. `feat/editorial-reading`: library, passage, questions, results and editors.
5. `feat/editorial-flashcards`: management, study and personalized homepage.
6. `feat/editorial-admin`: dashboard, users, import/recovery, audit, utility states and legacy cleanup.

Wait for owner review and merge between PRs. Preserve all 34 route declarations and inline workflows from the repository audit. No backend contracts, schemas or stored data change. Legacy feature palettes coexist temporarily; remove their overrides as each feature migrates.

## PR 1

Implemented semantic CSS properties, editorial font usage, SVG brand/favicon/default avatar, navigation image fallback and disclosures, notification bell, real public grammar lookup and reading rows, and vocabulary list/preview/detail/editor styling. Vocabulary remains behind its existing login guard. Search and page state use optional URL parameters. Pagination sits with results. Existing quality controls and destructive workflows remain.

The homepage uses public grammar rather than authenticated vocabulary; it never fabricates vocabulary examples or related entries. Member-specific personal decks are deferred to PR 5. Authentication branding remains for PR 2. Existing assets remain until their consumers migrate.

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

## Separate data issue

Production public Kanji responses reported jlpt=1 for 一 (11), 日 (6), 人 (8), 水 (5). The Kanji UI displays the API value directly; seed/import examples do not establish historical provenance. Investigate original source/import history separately. Do not relabel production data or globally invert Kanji values. Related vocabulary uses a different numbering convention; its display and Kanji grade labels belong in PR 3.

## Manual review for PR 1

- Guest and member homepage: search success, empty results, unavailable API and retry; real reading links.
- Vocabulary guest gate; member search, paging/back, selection, detail links and narrow layout.
- Admin vocabulary creation/editing, quality filters, bulk review and delete cancellation/error states.
- Mobile Menu; account/notification disclosures, unread actions, logout; missing/failed avatar image.
- Long Vietnamese names and Japanese entries at phone/tablet/desktop widths.

## CI fixture follow-up

Owner authorized fixing the existing catalog-lock CI failure. Concurrent Kanji fixture inserts used numeric suffixes, and update targets reused the same namespace with database IDs. Opposite ID allocation could collide with the other fixture. Rename targets now use a separate `updated-` prefix; locking assertions, test execution and CI configuration are unchanged. The subsequent verification policy revision permits targeted local tests and regression updates. CI confirmed the fixture fix, then hit an HTTP 403 from the runner package feed during browser dependency installation; retry once reasonably.

## Verification under revised policy

Local formatting, lint, type checking and production builds passed. Type checking reports three warnings in unchanged API test files; Vite reports the existing large-chunk warning. Focused existing navigation, vocabulary API and grammar presentation tests passed (47 tests). Vocabulary and auth-session browser checks passed on the existing desktop/mobile projects (20 tests), including new URL/history and guest public-lookup regressions. The session-race test now supplies valid grammar/reading homepage fixtures without changing its assertions. The initial local browser attempt lacked the matching binary; downloading only the matching headless binary resolved that setup issue. No new test framework, screenshot matrix or CI change was introduced. Latest-head CI remains to be monitored after push.
