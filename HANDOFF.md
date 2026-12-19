# Yume editorial migration handoff

PR #74 is the active visual approval checkpoint, branch `feat/editorial-foundation`, based on `origin/main` `836f3a4`. Do not merge automatically or start PR 2 before owner review and merge. The repository audit is complete; use [migration context](docs/editorial-migration.md) rather than repeating it.

## Verification policy

The owner revised the earlier blanket testing prohibition. Follow the editorial verification policy in [AGENTS.md](AGENTS.md): formatting, lint, type checking and whitespace checks before every push; production builds for substantial frontend changes; existing targeted tests and meaningful regression coverage for behavior changes. Preserve and monitor CI. Distinguish application, fixture and infrastructure failures; retry transient failures reasonably. Never weaken tests or disable CI. Do not add visual regression infrastructure or exhaustive screenshot matrices. The owner manually reviews visuals and usability on localhost.

## Six PRs (unchanged)

1. Foundation, navigation, public home and vocabulary (`feat/editorial-foundation`).
2. Authentication, profile and email (`feat/editorial-auth`).
3. Kanji and grammar (`feat/editorial-dictionary`).
4. Reading experience (`feat/editorial-reading`).
5. Flashcards and personalized homepage (`feat/editorial-flashcards`).
6. Administration and final cleanup (`feat/editorial-admin`).

## Current state

PR 1 implements the shared editorial palette/fonts/brand/navigation and home/vocabulary surfaces. Public home uses real grammar/reading content; vocabulary still requires login. Unsupported sample features are omitted. Remaining features temporarily retain legacy styling.

Commit `80988db` fixes the confirmed catalog-lock fixture collision using a separate Kanji rename namespace. CI passed catalog PostgreSQL checks and application build, then hit Microsoft Ubuntu package-feed HTTP 403 during browser installation. CI configuration and assertions are unchanged. Verification under the revised policy is being completed; do not treat earlier skipped checks as passes.

Stored Kanji classifications are deferred: 一, 日, 人 and 水 returned `jlpt: 1` from the public API. Do not change production data. Related-word JLPT formatting and grade labels belong to PR 3.

## Verification under revised policy

Local formatting, lint, type checking and production builds passed. Type checking reports three warnings in unchanged API test files; Vite reports the existing large-chunk warning. Focused existing navigation, vocabulary API and grammar presentation tests passed (47 tests). Vocabulary and auth-session browser checks passed on the existing desktop/mobile projects (20 tests), including new URL/history and guest public-lookup regressions. The session-race test now supplies valid grammar/reading homepage fixtures without changing its assertions. The initial local browser attempt lacked the matching binary; downloading only the matching headless binary resolved that setup issue. No new test framework, screenshot matrix or CI change was introduced. Latest-head CI remains to be monitored after push.
