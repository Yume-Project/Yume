# Yume API tests in Bruno

The Bruno collection covers every registered API operation plus static avatar retrieval. The [case map](coverage.md) links the original 241 DOCX cases to requests or records the reason they need separate handling. The [API review](../../docs/api-test-coverage.md) explains the differences between product expectations and the current contract.

## Run locally

Use a **disposable database and uploads directory**. The suite creates and deletes users and content, changes a fixture password, locks a fixture account, and uploads an image. Uploaded files remain after successful runs, and records may remain after a failed run. Start Yume, PostgreSQL, and Mailpit and apply the migrations and seed as described in the [repo setup](../../README.md). After seeding, run `pnpm --dir apps/api db:sync-word-kanji` from the repo root with the disposable database configured. This supplies the linked vocabulary fixture for the Kanji detail case. Use a seeded ADMIN for administration. The suite registers and verifies its own two USER accounts.

Run from this directory with pnpm. Set the local seeded admin password in your shell first.

```sh
cd tests/bruno
pnpm dlx @usebruno/cli@3.4.0 run --env local --env-var "adminPassword=$YUME_BRUNO_ADMIN_PASSWORD"
```

If the pinned CLI is already installed, run `bru run --env local --env-var "adminPassword=$YUME_BRUNO_ADMIN_PASSWORD"`. The `bruno` executable on Linux may be the desktop app. To run there, open this directory as a collection, select the local environment, supply the admin password, and keep HTTP cookies enabled.

The environment defaults to API port 3000 and Mailpit port 8025. Override `baseUrl`, `mailpitUrl`, or `adminEmail` with `--env-var` if needed. Keep one hostname for API requests so Bruno can reuse and clear the session cookie. Run the suite sequentially from the beginning because requests pass IDs and session state to later requests. Run against an isolated environment since the assertions depend on controlled data and modify it.

Verification requests look up freshly delivered mail by unique recipient in Mailpit. Mailpit is test infrastructure. Yume supplies the registration and verification endpoints.
