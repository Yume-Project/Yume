# Verification record

Repository preparation, December 17, 2026. This record distinguishes workstation
checks from acceptance on Azure. The approved initial VM is now running; application
cutover has not yet occurred.

## Completed local checks

- Node 24; frozen dependency installation from the existing worktree; Prisma 7.10.1
  client generated successfully.
- Root `pnpm check`: format, lint, type checks, 468 application tests and production
  build passed. 49 database-gated tests were skipped locally; CI runs the dedicated
  PostgreSQL job paths. Existing unnecessary-assertion warnings and the frontend
  bundle-size warning remain unchanged.
- Eleven deployment-script tests pass: successful release, startup rollback, pull
  failure, readiness rollback, manual rollback, foreign/mutable reference rejection,
  failed first deployment, idempotent release preserving rollback images, and
  stopping a publicly rejected first release, cached-image rollback during registry
  outage, and missing-cache/pull failure preserving release state. These mock only the Docker CLI;
  they are not a live VM rollback drill.
- Bash syntax validation and ShellCheck 0.11.0 passed for bootstrap, deploy, backup
  and the integration shell harness. Actionlint 1.7.12 passed for CI, Images and
  Azure deploy workflows.
- API, Nginx and migration build-stage images built using normal Docker bridge
  networking. Nginx syntax now validates during the Docker build (`nginx -t`).
- The existing combined runtime image passes `scripts/smoke-docker.sh`.
- The pinned cloudflared binary advertises `tunnel run --token-file`; no real
  tunnel token or Cloudflare account was used by this check.
- Azure read-only inspection returned zero ARM resources and an Enabled subscription.
  No Azure resource, budget, DNS record or identity was created by this continuation.

The live Nginx harness has passed static routing/cache/header checks, unknown Host
rejection, guest/Origin checks, disposable Mailpit delivery and one-time verification,
Secure/HttpOnly/SameSite cookies, avatar upload, the admin upload envelope, forged
forwarded-header limits, trusted/untrusted client-IP behavior, and file/database
readiness after container restart. Desktop (1280×900) and mobile (390×844) browser login/logout, secure-session and
horizontal-layout checks also passed. The final sample showed approximately
102 MiB API and 3.9 MiB Nginx memory; this is a brief test snapshot, not a load or
production capacity result. The harness removed its disposable containers,
networks and upload files after success.

## Failures found and corrected during preparation

The earlier checkpoint's floating test promises were fixed and root checks rerun.
The prior workstation kernel/module mismatch is no longer present; bridge networks
now work. No production isolation setting was relaxed to work around it.

Live checks found an unquoted Nginx regex, a dynamic Docker allocation collision
with the connector's trusted fixed IP, and test-harness issues involving CDPATH,
Node fetch Host normalization, a test client on the wrong network, and ephemeral
port reassignment across restarts. The regex is quoted, syntax is build-checked,
the dynamic address pool excludes the connector, and test clients use an explicit
HTTP Host boundary through the edge network with a stable disposable host port.

## Remaining operator acceptance gates

These require approved infrastructure or provider configuration and cannot be
proved by local tests or a green PR:

- Regional capacity, exact disk/IP benefit coverage, actual credit/meter usage,
  selected outbound connectivity, disk capacity and budget notification delivery.
- Ubuntu bootstrap, least-privilege Azure OIDC/RBAC, protected GitHub environment,
  GHCR package visibility/anonymous pulls and real tunnel-token permissions.
- Cloudflare DNS, HTTPS redirection, cache bypass and visitor-IP behavior end to end.
- Serial Console and lost-egress recovery drill; the VM agent alone is insufficient.
- Full production migration-name comparison, protected Northflank ephemeral uploads,
  resolution of the pre-existing missing-avatar reference and single-writer cutover.
- Approved off-VM file storage, AzCopy identity access, retention, backup failure
  monitoring and a successful file/database restore drill.
- Real hostname browser login/logout, authorized email delivery if needed, uploads,
  administrator flows, measured memory/CPU credits/latency, VM reboot and live
  deployment rollback. No additional real email was sent during preparation.

The owner subsequently approved merge after review/CI and the initial one-VM
P6/no-IP trial. Paid alternatives and additional recurring resources remain
unapproved. Budget alerts at $1/$5/$10 were configured with spending limit On.
Northflank automatic rebuilds were disabled while retaining its deployed commit.
These changes do not establish VM/Tunnel readiness or free-meter coverage.

## Approved infrastructure trial

- One Standard_B2ats_v2 x64 VM in Indonesia Central, Ubuntu 24.04 LTS, actual
  64 GiB Premium_LRS P6 OS disk, no dedicated Public IP. No paid backup, NAT,
  Bastion, extra VM or log workspace was created.
- Explicit nonprivate subnet egress reached GHCR, Docker's package feed, Neon,
  Mailjet and Cloudflare TCP/UDP tunnel endpoints. Serial Console login and sudo
  succeeded independently of guest network access; SSH password login is disabled.
- Docker bootstrap completed; runtime settings were transferred using CMS
  authenticated encryption, without plaintext credentials in Run Command. The
  transient transfer private key was removed. Backups remain disabled.
- A health-only Nginx/connector probe is publicly reachable over HTTPS. It has no
  application container or published host port. Cloudflare CLI login created the
  approved remotely managed tunnel and DNS route; the account certificate remains
  on the workstation and only a connector token is on the VM.
- Live HTTP testing found missing HTTPS redirection. The follow-up uses the
  connector's transport address and original protocol to redirect public HTTP,
  with tests proving untrusted protocol headers cannot force a redirect. The CLI
  account credential cannot edit zone settings; no other hostname was changed.
- Owner-approved GitHub production protection requires main plus owner review,
  permitting owner self-review for the initial deployment. A nonbillable
  user-assigned identity has only VM read and Run Command rights on this VM;
  federation is restricted to this repository's production environment. No client
  secret or subscription Contributor grant was created.
- $1/$5/$10 monthly budget alerts are configured to the signed-in owner; spending
  limit is On. The first authenticated post-allocation check still reports USD 100
  current/estimated credit, zero pending eligible charges and zero cost rows.
  Reporting delay means this does not establish P6 benefit coverage or a $0 bill.
- Northflank automatic rebuilds are disabled while retaining its previous deployed
  commit. Its current upload inventory is empty, matching the recorded baseline.
  The pre-existing database avatar reference remains unchanged.

Still pending: anonymous pulls of Yume's published GHCR packages, production
OIDC deployment execution, actual app functionality/email/uploads, one-writer
cutover, host reboot/restart and real deployment rollback. A requested full local
Neon backup/restore drill is awaiting explicit data/destination approval. Billing
meters and credit consumption must be rechecked after reporting catches up.
