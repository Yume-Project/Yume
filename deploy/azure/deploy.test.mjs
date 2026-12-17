import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

const script = fileURLToPath(new URL("./deploy.sh", import.meta.url));
const image = (kind, letter) =>
  `ghcr.io/yume-project/yume-${kind}@sha256:${letter.repeat(64)}`;
const refs = (letter) =>
  `API_IMAGE=${image("api", letter)}\nWEB_IMAGE=${image("web", letter)}\n`;

function fixture(run) {
  const root = mkdtempSync(join(tmpdir(), "yume-deploy-"));
  mkdirSync(join(root, "bin"));
  // Docker is the external process boundary. No real Docker or network calls.
  writeFileSync(
    join(root, "bin", "docker"),
    `#!/bin/sh
printf '%s\\n' "$*" >> "$YUME_DEPLOY_ROOT/calls"
case "$1" in
  pull) [ "$FAIL_PULL" != 1 ] ;;
  image) [ "$MISSING_LOCAL_IMAGE" != 1 ] ;;
  compose)
    case "$*" in
      *" up "*) ! grep -q 'cccccccccccc' "$YUME_DEPLOY_ROOT/release.env" ;;
      *" exec "*) [ "$FAIL_READY" != 1 ] || ! grep -q 'bbbbbbbbbbbb' "$YUME_DEPLOY_ROOT/release.env" ;;
      *) exit 0 ;;
    esac ;;
  *) exit 0 ;;
esac
`,
    { mode: 0o755 },
  );
  writeFileSync(join(root, "bin", "sleep"), "#!/bin/sh\nexit 0\n", {
    mode: 0o755,
  });
  const execute = (args, extra = {}) =>
    spawnSync("bash", [script, ...args], {
      env: {
        ...process.env,
        PATH: `${join(root, "bin")}:${process.env.PATH}`,
        YUME_DEPLOY_ROOT: root,
        ...extra,
      },
      encoding: "utf8",
    });
  try {
    run({ root, execute });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

await test("records a successful release and retains the previous image pair", () =>
  fixture(({ root, execute }) => {
    writeFileSync(join(root, "release.env"), refs("a"));
    assert.equal(execute([image("api", "b"), image("web", "b")]).status, 0);
    assert.equal(readFileSync(join(root, "release.env"), "utf8"), refs("b"));
    assert.equal(readFileSync(join(root, "previous.env"), "utf8"), refs("a"));
  }));

await test("failed container startup restores the original release without deleting data", () =>
  fixture(({ root, execute }) => {
    writeFileSync(join(root, "release.env"), refs("a"));
    writeFileSync(join(root, "uploads-sentinel"), "keep");
    assert.equal(execute([image("api", "c"), image("web", "c")]).status, 1);
    assert.equal(readFileSync(join(root, "release.env"), "utf8"), refs("a"));
    assert.equal(readFileSync(join(root, "uploads-sentinel"), "utf8"), "keep");
  }));

await test("failed pull leaves the current release unchanged", () =>
  fixture(({ root, execute }) => {
    writeFileSync(join(root, "release.env"), refs("a"));
    assert.notEqual(
      execute([image("api", "b"), image("web", "b")], { FAIL_PULL: "1" })
        .status,
      0,
    );
    assert.equal(readFileSync(join(root, "release.env"), "utf8"), refs("a"));
  }));

await test("failed readiness rolls back even when container startup succeeded", () =>
  fixture(({ root, execute }) => {
    writeFileSync(join(root, "release.env"), refs("a"));
    assert.equal(
      execute([image("api", "b"), image("web", "b")], { FAIL_READY: "1" })
        .status,
      1,
    );
    assert.equal(readFileSync(join(root, "release.env"), "utf8"), refs("a"));
  }));

await test("manual rollback switches both images and retains the release being replaced", () =>
  fixture(({ root, execute }) => {
    writeFileSync(join(root, "release.env"), refs("b"));
    writeFileSync(join(root, "previous.env"), refs("a"));
    assert.equal(execute(["--rollback"]).status, 0);
    assert.equal(readFileSync(join(root, "release.env"), "utf8"), refs("a"));
    assert.equal(readFileSync(join(root, "previous.env"), "utf8"), refs("b"));
  }));

await test("rejects mutable tags and foreign registry images before invoking Docker", () =>
  fixture(({ root, execute }) => {
    assert.equal(
      execute(["ghcr.io/yume-project/yume-api:latest", image("web", "a")])
        .status,
      1,
    );
    assert.equal(
      execute([
        image("api", "a").replace("yume-project", "other"),
        image("web", "a"),
      ]).status,
      1,
    );
    assert.equal(
      execute([
        image("api", "a").replace("@sha256:", "@sha256:x@sha256:"),
        image("web", "a"),
      ]).status,
      1,
    );
    assert.equal(existsSync(join(root, "calls")), false);
  }));

await test("failed first deployment stops traffic and leaves no successful release record", () =>
  fixture(({ root, execute }) => {
    assert.equal(execute([image("api", "c"), image("web", "c")]).status, 1);
    assert.equal(existsSync(join(root, "release.env")), false);
    assert.match(readFileSync(join(root, "calls"), "utf8"), /stop nginx api/);
  }));

await test("reapplying the current pair preserves the last distinct rollback pair", () =>
  fixture(({ root, execute }) => {
    writeFileSync(join(root, "release.env"), refs("b"));
    writeFileSync(join(root, "previous.env"), refs("a"));
    assert.equal(execute([image("api", "b"), image("web", "b")]).status, 0);
    assert.equal(readFileSync(join(root, "release.env"), "utf8"), refs("b"));
    assert.equal(readFileSync(join(root, "previous.env"), "utf8"), refs("a"));
    assert.doesNotMatch(readFileSync(join(root, "calls"), "utf8"), /image rm/);
  }));

await test("public rejection of the first release closes traffic without deleting uploads", () =>
  fixture(({ root, execute }) => {
    writeFileSync(join(root, "release.env"), refs("a"));
    writeFileSync(join(root, "uploads-sentinel"), "keep");
    assert.equal(execute(["--rollback"]).status, 0);
    assert.equal(existsSync(join(root, "release.env")), false);
    assert.equal(readFileSync(join(root, "uploads-sentinel"), "utf8"), "keep");
    assert.match(readFileSync(join(root, "calls"), "utf8"), /stop nginx api/);
  }));

await test("rollback uses cached digest images when the registry is unavailable", () =>
  fixture(({ root, execute }) => {
    writeFileSync(join(root, "release.env"), refs("b"));
    writeFileSync(join(root, "previous.env"), refs("a"));
    assert.equal(execute(["--rollback"], { FAIL_PULL: "1" }).status, 0);
    assert.equal(readFileSync(join(root, "release.env"), "utf8"), refs("a"));
    assert.doesNotMatch(readFileSync(join(root, "calls"), "utf8"), /^pull /m);
  }));

await test("rollback with missing local images and a failed pull preserves current state", () =>
  fixture(({ root, execute }) => {
    writeFileSync(join(root, "release.env"), refs("b"));
    writeFileSync(join(root, "previous.env"), refs("a"));
    assert.notEqual(
      execute(["--rollback"], { FAIL_PULL: "1", MISSING_LOCAL_IMAGE: "1" })
        .status,
      0,
    );
    assert.equal(readFileSync(join(root, "release.env"), "utf8"), refs("b"));
    assert.equal(readFileSync(join(root, "previous.env"), "utf8"), refs("a"));
  }));
