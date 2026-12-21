# Yume on Azure: Nginx, Compose and Cloudflare Tunnel

Yume runs at `https://yume.quangdung.dev` on the existing Azure VM. This guide
covers service operations, recovery and the original provisioning procedures.
Use the deployed release workflow for routine changes; do not repeat bootstrap
or cutover steps on a running system.

DevMind shares the VM through its own Compose project, network and secrets. Yume
owns the existing tunnel connector. Preserve the other application's containers
and routing during releases. Infrastructure changes and paid services require
separate owner approval; [COSTS.md](COSTS.md) retains planning context. See
[VERIFICATION.md](VERIFICATION.md) for dated acceptance and incident records.

## Architecture and responsibilities

```text
Browser --HTTPS--> Cloudflare edge --encrypted tunnel--> cloudflared
                                                        |
                                              HTTP, private Docker edge network
                                                        |
                                                  Nginx :8080
                                                   /        \
                                             React files   /api, /uploads
                                                               |
                                                     Express :3000
                                                        /           \
                                                   Neon TLS       Mailjet HTTPS
```

Cloudflare supplies public DNS, browser TLS and the outbound tunnel. Nginx is the
origin web server: static files, SPA routing, proxy limits and forwarded-header
normalization. Express retains authentication, authorization, validation, upload
filtering and all database behavior. PostgreSQL stays on the existing Neon account;
email stays on the existing Mailjet account and verified sender. No database or
mail server runs on the VM. The original Docker `runtime` target remains the default
combined web/API image for the existing Northflank deployment.

A tunnel removes the need for inbound application ports. It **does not provide
outbound Internet access to the VM**. Azure egress must work before bootstrap,
registry pulls, the VM agent, Neon, Mailjet or the connector can work.

## Host, processes and persistent state

Use Ubuntu Server 24.04 LTS, x64, with the approved B2ats_v2 candidate. Build images
in GitHub Actions, never on the 1 GiB VM. Current container limits total 544 MiB:
API 384, Nginx 64, connector 96. The OS, Docker, page cache and temporary maintenance
processes need the remainder. These are initial limits, not a load-test result.
Bootstrap adds 1 GiB swap only if no swap exists; sustained swapping is a capacity
problem. B-series CPU credits can also limit sustained work.

Run `sudo bash deploy/azure/bootstrap.sh` **only on an approved VM**, from the
reviewed checkout. It installs Docker's Ubuntu packages, enables Docker and daily
security updates (without automatic reboot), and installs the files below. It
creates no Azure resources. Schedule and verify security reboots manually.

| Path/process                            | Owner / purpose                                     |
| --------------------------------------- | --------------------------------------------------- |
| `/etc/yume`                             | root, 0700; secret files live here                  |
| `/etc/yume/api.env`                     | root, 0600; database, Redis and email configuration |
| `/etc/yume/tunnel.token`                | UID 65532, 0400; only connector needs read access   |
| `/srv/yume/compose.yaml`                | root-managed reviewed service definition            |
| `/srv/yume/bin/deploy`, `backup`        | root, 0750; privileged operations                   |
| `/srv/yume/release.env`, `previous.env` | root, 0600; current/previous image digests          |
| `/srv/yume/data/uploads`                | UID/GID 1000, 0750; durable avatar files            |
| API / Nginx / connector                 | UID 1000 / 101 / 65532 respectively                 |
| Docker / backup systemd service         | root; Docker access is effectively root access      |

Rootless application processes have read-only container roots, all capabilities
dropped, no privilege escalation, bounded logs and restart policies. Temporary
paths are tmpfs. The uploads bind mount survives container recreation, not loss of
the OS disk. Images, logs, uploads and backups share that disk; monitor free space.
Do not add routine users to the Docker group. Bootstrap does not configure SSH,
NSG rules, Serial Console credentials, Azure identities or Cloudflare settings.

There are two Docker bridges: `edge` (connector and Nginx) and `app` (Nginx and API).
Only the connector has the trusted fixed address `172.30.10.2` on `172.30.10.0/28`.
Dynamic edge addresses are allocated from `172.30.10.8/29`, reserving the
connector address even when the tunnel profile is disabled. Check for conflicts
with host/VNet/VPN routes before installation. The app bridge
permits outbound NAT for Neon/Mailjet; `internal: true` would break that. No service
publishes a host port. Access to Docker or root can bypass this trust boundary.

## DNS, tunnel and Nginx configuration

After infrastructure approval, create one remotely managed tunnel named `yume`.
Configure the published hostname `yume.quangdung.dev` with service
`http://nginx:8080` and a final unmatched-host HTTP 404 rule. Preserve the public
Host header; if Cloudflare overrides it, use `yume.quangdung.dev`. The DNS record is
the tunnel's proxied CNAME to `<tunnel-id>.cfargotunnel.com`, not an A record to the
VM. Nginx redirects public HTTP requests to HTTPS using the original protocol supplied
by the trusted connector; this does not change other hostnames in the zone. Avoid Cache Everything rules: bypass
cache for `/api/*` and `/uploads/*`, and honor the origin's cache headers.

Store the tunnel token privately; never pass it as a workflow input or commit it.
With Compose file-backed secrets, host file permissions are significant. Install
it with owner `65532:65532`, mode `0400`, under root-only `/etc/yume`; a root-owned
0600 source will be unreadable to the nonroot connector. Recreate the connector
after rotating the token. Allow outbound DNS, HTTPS and Cloudflare's documented
TCP/UDP 7844 tunnel transport; verify against the current provider firewall guide.
Public Yume pages remain public; do not put a login wall over the application.

| Directive                                      | Why it exists                                                                            |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `worker_processes 1`, `worker_connections 256` | Small starting footprint; measure before tuning                                          |
| `listen 8080`, `/tmp` pid/temp files           | Unprivileged, read-only container operation                                              |
| `server_name`, default server `444`            | Reject unexpected Host values; health remains available locally                          |
| `set_real_ip_from 172.30.10.2`                 | Only the connector may supply `CF-Connecting-IP`                                         |
| replacement `X-Forwarded-For`                  | Discard caller-supplied proxy chains; Express trusts one hop                             |
| trusted-peer protocol map / HTTP 308           | Redirect public HTTP to HTTPS; untrusted protocol headers cannot force a redirect        |
| replacement `X-Forwarded-Proto https`          | Public edge is HTTPS; never publish this listener directly                               |
| `resolver 127.0.0.11`, variable upstream       | Follow API container IP changes through Docker DNS                                       |
| `try_files`                                    | Serve files, fall back to React for pages, keep asset failures as JSON 404               |
| `client_max_body_size 3m` / import `26m`       | Avatar envelope and five 4 MiB import files plus manifest; Express enforces exact limits |
| import read timeout `180s`                     | Allow existing synchronous import work to complete                                       |
| static header include                          | Retain CSP, font allowances, nosniff and other browser protections                       |
| hashed assets immutable / HTML no-cache        | Cache content-addressed bundles while revalidating entry pages                           |
| proxy `no-store`, `proxy_cache off`            | Keep sessions, API and uploads out of shared response caches                             |
| JSON access log using `$uri`                   | Omit verification query tokens from access logs                                          |

Uploads deliberately pass through Express for its image extension checks and
sandbox CSP. Never serve the upload bind mount as unrestricted Nginx static files.
Nginx error logs and application logs can still contain diagnostic context; restrict
operator access and avoid logging secrets. Public TLS ends at Cloudflare; the
Cloudflare-to-connector tunnel is encrypted and the final HTTP hop stays inside the
VM's private Docker network.

## Release pipeline and identity

1. PR CI runs format/lint/type checks, application and database tests, browser
   workflows, the default Docker smoke test, deployment recovery tests, and the
   disposable Nginx integration harness.
2. A successful push CI on `main` triggers **Images**. It builds the API `runtime`
   and Nginx targets from that checked commit and pushes commit tags to
   `ghcr.io/yume-project/yume-api` and `yume-web`. The run summary records digests.
   Manual publishing also requires a checked commit that is an ancestor of main.
3. **Azure deploy** is manual on `main`. Supply the approved API and web digests.
   It validates registry, source/revision labels, matching revisions and successful
   main CI, then invokes the host deployment through Azure OIDC and Run Command.
   The runner requires an exact marker printed after shell success; extension
   completion alone is insufficient. Public contract failure requests rollback.

Configure the GitHub `production` environment with required reviewers, main-only
branch access. The owner approved initial self-review because the triggering and
reviewing account is the owner; the configured environment requires owner review
and permits that self-review. Add an independent reviewer and disable self-review
if the operating model later requires separation.
Confirm protection is enforced before enabling deployment. Add environment secrets
`AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, and variables
`AZURE_RESOURCE_GROUP`, `AZURE_VM_NAME`. The approved deployment uses the nonbillable user-assigned identity `id-yume-github`
with federated subject `repo:Yume-Project/Yume:environment:production`, audience
`api://AzureADTokenExchange`. Scope its custom deployment role to the one VM, with
`Microsoft.Compute/virtualMachines/read` and
`Microsoft.Compute/virtualMachines/runCommand/action`. Validate these minimal
permissions before production; do not grant subscription Contributor. Run Command
is root execution: protect environment approvers and workflow changes accordingly.
No client secret or SSH private key belongs in Actions.

The publisher uses `GITHUB_TOKEN` with `packages:write`. Published packages can
initially be private. **Publication does not prove anonymous pull access.** Choose
public visibility after review, then test both approved digests using an empty
Docker credential directory on the runner and VM. The deployment workflow currently
expects anonymous pulls. If private packages are required, review a read-only
`read:packages` credential flow for both runner and VM before deployment.

Copy reviewed Compose and host scripts during initial bootstrap. Subsequent image
releases do not update these host files or apply migrations. Review and install
configuration/script changes separately before releasing images that need them.
The manual deploy workflow uses the main branch workflow and acceptance script;
confirm compatibility when choosing an older image pair.

## First release and manual operations

Populate `/etc/yume/api.env` from `api.env.example`, retaining existing Neon,
Redis and Mailjet values privately. Preserve any existing `CONTENT_IMPORT_PREVIEW_SECRET`
so restarts do not invalidate previews unexpectedly. Use the exact public
`WEB_BASE_URL=https://yume.quangdung.dev`. Never copy the example placeholders.

Before first deployment, compare every applied production migration name with the
reviewed repository. Use read-only inspection first. If a migration is necessary,
back up the database and explicitly review it, then run from a trusted workstation
with the private direct database URL:

```sh
pnpm --filter api exec prisma migrate deploy --config prisma7.config.ts
```

Do not run seeds, reset the database or use `migrate dev` on production. This patch
contains no new schema migration.

## Redis session store

Yume shares the existing DevMind Upstash Redis database over TLS. Keep Yume data
under `yume:session:v1:`; do not change Redis database settings or use broad
cleanup commands. `REDIS_URL` belongs only in the existing root-owned,
0600 `/etc/yume/api.env` file. Enter it through the approved secure host-secret
process. Do not put it in GitHub workflow inputs, release metadata, command-line
arguments, logs, deployment output or repository files. The checked-in example
uses only a local development URL.

Configure `REDIS_URL` before deploying the Redis-session API image. The API uses
the existing ioredis TCP/TLS connection, bounded request timeouts and fail-closed
authentication. Session issue and revocation each use one short atomic Lua call;
authenticated lookup uses a token `GET` and an account-generation `GET` so no
script needs to construct a key dynamically. PostgreSQL remains authoritative for
current user status and role.

The session key stores only the database user ID and a random 128-bit account
generation; the opaque browser token is SHA-256 hashed before it becomes a Redis
key. Cookie and Redis expiry share the existing seven-day lifetime. Generation
keys live slightly longer than the maximum session lifetime. Lookup fails closed
when a generation key is missing, and a later login creates a fresh random
generation instead of restoring a default value. A missing or evicted generation
therefore cannot make an older session valid again.
Expected Redis work is two `GET`s per authenticated request, one `EVAL` plus its
three script commands on login, one `EVAL` plus `DEL` on logout, and one `EVAL`
plus `SET` per account-wide revocation. The scripts receive their keys
explicitly; no key scans, new Redis database, new account, migration or new paid
service is involved. See [Upstash billing](https://upstash.com/docs/redis/overall/billing)
for how scripts and their internal commands are counted.

No data migration is performed. The PostgreSQL `sessions` table and its existing
rows remain for rollback, but Redis is authoritative after the new image starts.
Existing users must sign in again because old PostgreSQL sessions are not copied
to Redis. New Redis sessions are not written to PostgreSQL; after an image rollback,
users who signed in since cutover must sign in again. Keep the PostgreSQL table in
place. Existing logout, password-change and account-lock flows still remove any
legacy PostgreSQL session rows while invalidating Redis sessions. PostgreSQL
session deletions commit before a later Redis revocation can invalidate sessions;
this prevents a failed PostgreSQL transaction followed by image rollback from
restoring a legacy session the older app would accept. Lock and delete revocations
run after the PostgreSQL transaction commits, with current user status or row
absence denying access if Redis revocation fails.

Use a disposable Redis instance for CI and local integration tests. Never aim test
commands at the shared production database. No Redis service is added to Azure
Compose and no production keys are touched by build or test workflows.

Host commands (run as root; replace placeholders with actual reviewed digests):

```sh
/srv/yume/bin/deploy ghcr.io/yume-project/yume-api@sha256:<digest> ghcr.io/yume-project/yume-web@sha256:<digest>
/srv/yume/bin/deploy --rollback

docker compose --project-name yume --project-directory /srv/yume --env-file /srv/yume/release.env --profile tunnel ps
docker compose --project-name yume --project-directory /srv/yume --env-file /srv/yume/release.env --profile tunnel logs --tail 80 api nginx cloudflared
```

Deploy locks against concurrent releases, pulls new releases first, atomically writes the image
pair, waits for Compose health and probes readiness plus the frontend through Nginx.
On failure it restores the old pair. An unsuccessful first internal deployment
stops Nginx/API and removes the release record. Reapplying the same pair preserves
the last distinct rollback pair. Manual rollback first uses locally cached exact digest images, so a registry outage
does not prevent recovery when both images remain on disk. It pulls only missing
rollback images and leaves state unchanged if that pull fails. Only older app-specific image references are
retired; there is no global prune and uploads are never deleted. Failed rollback
requires operator recovery. Public-check rollback on the **first** release stops Nginx/API and removes the
release record because there is no previous pair. Repair before reopening the route.

Test an approved public release with:

```sh
node scripts/smoke-azure-public.mjs https://yume.quangdung.dev
```

This only checks public readiness, static files and guest/Origin gates. Complete
browser login/logout, avatar, admin import, reboot, load and rollback acceptance
on the actual VM before cutover. Do not send another real verification email
without authorization; preparation uses disposable Mailpit only.

## Single-writer cutover and rollback

The existing Northflank upload filesystem is ephemeral. The inspection baseline
was zero upload files and one database avatar reference; that missing file predates
this migration. Record the exact missing key privately; recover from a known copy
or obtain owner approval to repair the reference. Do not silently clear it.

Before this PR is merged, archive current uploads and verify Northflank's
repository auto-deploy behavior. A main-branch rebuild can discard ephemeral files
even before DNS cutover. Arrange a reviewed pause/manual-deploy setting first.

For final transfer, stop the old Northflank service using its operational controls,
verify its public API is unavailable and that no old instance remains, then take
the final file inventory/archive through the hosting console. If stopped instances
cannot be accessed, arrange and test a hosting ingress/write block **before**
cutover, archive while blocked, then stop the old instance. No generic maintenance
mode is implemented by this patch. If neither mechanism can be verified, cutover
is blocked. Also keep new ingress blocked until the final restore and hashes pass.
This short outage establishes one writer; DNS changes alone cannot freeze the old
hosting URL. Preserve Neon contents and compare database/file references.

Restore files with UID/GID 1000 and mode 0750 directories, verify hashes, start
Azure and allow new ingress only after acceptance. Keep the old service available
as a stopped rollback option. Both versions can share Neon only if schema remains
compatible. Image rollback preserves the Azure upload mount. A hosting rollback
after Azure has accepted writes requires another freeze and copying current files
back to durable old-host storage before reopening it. Never run both writable
origins with independent upload stores.

## Backups and restore

Preserve a verified private off-VM archive before cutover and risky operations.
For the approved trial, use operator-controlled local storage without adding a paid
cloud service. Continuous off-VM backup is not yet configured; record the resulting
recovery limits. The following Blob procedure is an **unselected alternative**:
one private Hot LRS Blob account/container would require separate cost approval.
Do not enable public access, SAS URLs in config, or shared account keys. Give the
VM's system-assigned managed identity `Storage Blob Data Contributor` scoped to the
backup container. The Actions deployment identity is separate. Install a reviewed
AzCopy release/checksum; bootstrap deliberately does not install it.

Write `/etc/yume/backup.env` root-owned 0600:

```text
BACKUP_CONTAINER_URL=https://<approved-account>.blob.core.windows.net/<private-container>
```

`backup.sh` archives uploads to private temporary storage and uploads the archive
and SHA256 checksum using managed identity. The timer is installed **disabled**.
After a successful manual run and restore test, enable it:

```sh
systemctl start yume-backup.service
journalctl -u yume-backup.service --no-pager -n 30
systemctl enable --now yume-backup.timer
systemctl list-timers yume-backup.timer
```

Propose 14-day Blob lifecycle deletion for `uploads-` archives and checksums, with
no versioning/soft-delete/snapshots unless their retention and charges are reviewed.
Lifecycle configuration is an operator step, not created by these scripts. A local
backup command is not evidence of a successful restore. Monitor timer failures
and the age of the newest remote archive. Daily cadence implies up to a day of file
loss; this is not a transaction-consistent database/file snapshot. Avatar replace
or delete during tar may cause failure or mismatch. Freeze writes for a consistent
cutover archive; investigate failed daily jobs rather than ignoring them.

Restore drill: download a selected archive and its checksum privately, verify with
`sha256sum -c`, inspect archive entries, then extract into an empty staging directory.
Compare file hashes and database avatar references. During a write freeze, stop
API, retain the current upload directory, install the reviewed restore with owner
1000:1000 and correct permissions, restart API, and verify HTTP retrieval through
Nginx. Reopen writes only after success. Never extract an untrusted archive as root.
Existing Neon backup/PITR availability depends on its current plan; verify retention
and restore to a separate database before relying on it. A file-only backup cannot
restore users, sessions or learning progress.

## Health, troubleshooting and recovery

`/nginx-health` proves Nginx liveness; `/api/health` proves Express liveness without
waking Neon. Deployment separately checks `/api/ready`, which queries PostgreSQL.
Unhealthy containers are marked unhealthy; Docker restart policies alone do not
restart a running unhealthy process. Monitor and intervene instead of assuming
self-healing. Check `docker stats --no-stream`, `free -m`, `df -h`, `journalctl -u
docker`, and backup status. Avoid frequent external readiness polling if Neon idle
behavior matters. There is no Prometheus/Grafana or paid log workspace in this plan.

| Symptom                                 | First checks                                                                                            |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Cloudflare 1033 / 502                   | Connector logs, token readability, origin hostname/port, outbound 7844 and DNS                          |
| Nginx 502                               | API health/logs, Docker DNS, memory/OOM, Neon connectivity                                              |
| Readiness 503                           | Database URL/TLS, Neon cold start, connection quota and egress                                          |
| Login/POST 403                          | Exact WEB_BASE_URL and Host, verification/account state, Origin/Fetch Metadata                          |
| Everyone hits 429                       | CF-Connecting-IP trust, connector static address; never increase trusted hops blindly                   |
| Avatar upload fails                     | Bind-mount UID 1000, disk free space, image/body limits                                                 |
| Connector cannot read token             | File bind source ownership/mode; Compose does not remap file secret permissions                         |
| GHCR pull denied                        | Package visibility; anonymous pull test, DNS/TLS/egress                                                 |
| Deploy succeeded but public check fails | Tunnel/DNS/cache/Host rules; internal probes alone are insufficient                                     |
| Deploy cannot roll back                 | Previous pair present, registry reachable, host config compatible; first-release rollback stops traffic |
| Bridge creation fails locally           | Running kernel/modules and veth support; never change production isolation to mask this                 |

Primary administration is Azure Run Command via the VM agent, with no open SSH.
It still requires agent health and outbound connectivity. Use it to inspect
`systemctl status docker`, routes, DNS and connector logs without printing secrets.
Do not put credentials in Run Command scripts/output, which Azure retains.

Before accepting a no-IP VM, configure and **test** Serial Console as independent
recovery: managed boot diagnostics enabled, serial getty available, an operator
account with a strong privately stored local console password, and appropriate
Azure operator RBAC. Keep SSH password login disabled. Managed boot diagnostics
avoids a separate user storage account. Console setup and a lost-egress drill have
not been performed by this repository patch. If unsupported/unavailable, repair
NSG/subnet/NIC settings through the management plane; any temporary Standard IP
and restricted operator SSH rule require separate cost approval. Run Command
cannot repair every guest/egress failure. No Bastion, NAT Gateway or extra repair
VM is authorized.

## Verification and portability

See [VERIFICATION.md](VERIFICATION.md) for dated local and production acceptance records.
For a disposable Docker host with working bridges and Node 24:

```sh
pnpm install --frozen-lockfile
pnpm db:generate
pnpm check
node --test deploy/azure/deploy.test.mjs
pnpm exec playwright install chromium
docker build --target runtime -t yume-api:test .
docker build --target nginx -t yume-web:test .
docker build --target build -t yume-build:test .
bash scripts/smoke-nginx.sh yume-api:test yume-web:test yume-build:test
```

The harness creates and removes disposable PostgreSQL/Mailpit services, uploads
and test accounts. It must never receive production credentials. It checks proxy
trust/rate limits, CSRF, secure sessions, email verification, uploads, container
restart persistence and desktop/mobile login. It does not simulate Azure or a
real Cloudflare account. `deploy.test.mjs` mocks the Docker CLI to exercise failure
and rollback branches; those are separate from live container acceptance tests.

To move to another Ubuntu VPS, install the same reviewed scripts/Compose, approved
image digests and private env files. Verify outbound connectivity, recreate or move
the tunnel connector, freeze old writes, transfer verified uploads, then test and
cut over with a single writer. Neon and Mailjet remain unchanged. Replace Azure
OIDC/Run Command with the new provider's reviewed administration mechanism. Check
its backup, firewall and billing controls independently.

## Application runtime settings

### Email delivery

`EMAIL_PROVIDER` defaults to SMTP in development and Mailjet when
`NODE_ENV=production`; an explicit `smtp` or `mailjet` value overrides the default.
Invalid settings or delivery failure do not silently switch providers. SMTP uses
`SMTP_HOST`, `SMTP_PORT` and `SMTP_FROM`. Mailjet uses backend-only
`MAILJET_API_KEY`, `MAILJET_API_SECRET` and `MAILJET_SENDER_EMAIL`, with an HTTPS
`WEB_BASE_URL` for verification links. Keep the sender verified and real values
in private runtime settings. Apps sharing a Mailjet account share its quota.
Delivery is not automatically retried. Verification links expire after 30 minutes;
requests retain the database-coordinated 60-second account cooldown.

### Liveness, readiness and shutdown

`HEALTH_LOG_ENABLED=true` records health status and processing time. Startup logs
include the listening port and `GIT_COMMIT_SHA` or `RENDER_GIT_COMMIT`, if supplied.
Health does not query PostgreSQL. Readiness returns `200 {"status":"ready"}` or
503 with `unavailable` / `draining`, before session middleware.

The readiness pool allows one connection per instance, shares an in-flight probe,
and bounds connection establishment, client query time and statement execution
to two seconds each. Its idle connection expires after ten seconds. Budget one
extra database connection per instance. The Prisma application pool allows five
seconds for connection establishment and transactions wait up to five seconds
before starting. These limits bound waiting; they do not guarantee readiness
during database wake-up. Docker liveness deliberately does not keep Neon awake.

SIGTERM/SIGINT stops accepting new connections, rejects new requests on existing
connections, waits for active work and closes Prisma/readiness pools.
`SHUTDOWN_TIMEOUT_MS` defaults to 10000 (allowed range 100–30000). Keep it below
the platform stop grace period; expiry closes remaining connections and exits 1.
Interrupted content imports resume through receipts as described in the
[data-model guide](../../docs/data-model.md#bulk-import-learning-content).

### Request protection

Browser writes validate Origin and Fetch Metadata against `WEB_BASE_URL`.
Clients without those headers still need normal authentication. Set
`TRUST_PROXY_HOPS` for the actual path: one for the Nginx-to-Express production
path, zero locally. Do not allow a shorter route to Express with a larger trust
value or accept unnormalized caller-supplied proxy headers.

Per-instance IP limits are 20 logins per 15 minutes, five registrations per hour,
ten verification requests per hour and ten password changes per 15 minutes.
HTTP 429 includes rate-limit/retry headers. Verification requests also reserve
a database-backed account cooldown and return a generic 202 response. Scaling
beyond one instance requires accounting for the per-instance IP limiter.

### Production smoke workflow

Set the repository variable `YUME_PRODUCTION_URL` to the deployed HTTPS origin.
Run **Actions → Production smoke test → Run workflow**. It checks grammar search,
detail and a translated example using the seeded pattern `〜は〜です`, independently
of release CI. Failed browser runs retain screenshots/traces for seven days.
To run the same check locally:

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
YUME_PRODUCTION_URL=https://yume.quangdung.dev pnpm smoke:production
```

Only run production checks within the authorized scope; use disposable services
for mutating database, authentication and upload tests. The default combined
Docker runtime remains available for local verification:

```sh
docker build -t yume:local .
bash scripts/smoke-docker.sh yume:local
```

It serves web/API on port 3000 (`PORT` can override it). A real deployment needs a
reachable `DATABASE_URL`, matching `WEB_BASE_URL` and applied production Prisma
migrations before code that depends on them starts. Never run development seed
or `prisma migrate dev` commands against production.
