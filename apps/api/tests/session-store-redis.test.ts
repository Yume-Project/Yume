import { createHash, randomBytes, randomInt } from "node:crypto";
import Redis from "ioredis";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createSessionStore,
  issueSession,
  removeSession,
  resolveSessionUserId,
  revokeAccountSessions,
  sessionStoreKeys,
} from "../src/lib/session-store.js";
import { redis } from "../src/lib/redis.js";

const url = process.env.SESSION_STORE_TEST_REDIS_URL;
const disposable = url ? new URL(url) : null;
const enabled =
  disposable !== null &&
  ["127.0.0.1", "localhost", "[::1]"].includes(disposable.hostname);
if (process.env.CI && !enabled)
  throw new Error("CI requires a disposable loopback Redis URL");
const control = enabled ? new Redis(url!) : null;
const keys = new Set<string>();

const tokenHash = () =>
  createHash("sha256").update(randomBytes(32)).digest("hex");
const accountId = () => randomInt(1_000_000_000, 2_000_000_000);
const remember = (userId: number, hash: string) => {
  keys.add(sessionStoreKeys.sessionKey(hash));
  keys.add(sessionStoreKeys.generationKey(userId));
};

afterAll(async () => {
  try {
    if (control && keys.size) await control.del(...keys);
  } finally {
    if (control) await control.quit();
    redis.disconnect();
  }
});

beforeAll(async () => {
  if (enabled && redis.status !== "ready")
    await new Promise<void>((resolve) => redis.once("ready", resolve));
});

describe.skipIf(!enabled)("Redis-backed sessions", () => {
  it("issues hashed opaque sessions with bounded Redis expiry", async () => {
    const userId = accountId();
    const hash = tokenHash();
    remember(userId, hash);
    const expiresAt = new Date(Date.now() + 60_000);

    await issueSession(userId, hash, expiresAt);

    expect(await resolveSessionUserId(hash)).toBe(userId);
    expect(sessionStoreKeys.sessionKey(hash)).toContain(
      "yume:session:v1:token:",
    );
    expect(sessionStoreKeys.sessionKey(hash)).toMatch(
      new RegExp(`^yume:session:v1:token:${hash}$`),
    );
    expect(
      await control!.pttl(sessionStoreKeys.sessionKey(hash)),
    ).toBeGreaterThan(0);
    expect(
      await control!.pttl(sessionStoreKeys.generationKey(userId)),
    ).toBeGreaterThan(await control!.pttl(sessionStoreKeys.sessionKey(hash)));
    expect(await control!.get(sessionStoreKeys.sessionKey(hash))).toMatch(
      new RegExp(`^${userId}:[a-f0-9]{32}$`),
    );
  });

  it("expires sessions and logout removes only the selected session", async () => {
    const userId = accountId();
    const expiring = tokenHash();
    const remaining = tokenHash();
    remember(userId, expiring);
    remember(userId, remaining);
    await issueSession(userId, expiring, new Date(Date.now() + 150));
    await issueSession(userId, remaining, new Date(Date.now() + 60_000));

    await removeSession(remaining);
    expect(await resolveSessionUserId(remaining)).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 180));
    expect(await resolveSessionUserId(expiring)).toBeNull();
  });

  it("revokes all sessions for one account without affecting another", async () => {
    const userId = accountId();
    const otherUserId = accountId();
    const first = tokenHash();
    const second = tokenHash();
    const other = tokenHash();
    for (const [id, hash] of [
      [userId, first],
      [userId, second],
      [otherUserId, other],
    ] as const)
      remember(id, hash);

    const expiresAt = new Date(Date.now() + 60_000);
    await Promise.all([
      issueSession(userId, first, expiresAt),
      issueSession(userId, second, expiresAt),
      issueSession(otherUserId, other, expiresAt),
    ]);
    await revokeAccountSessions(userId);

    expect(await resolveSessionUserId(first)).toBeNull();
    expect(await resolveSessionUserId(second)).toBeNull();
    expect(await resolveSessionUserId(other)).toBe(otherUserId);
    const replacement = tokenHash();
    remember(userId, replacement);
    await issueSession(userId, replacement, expiresAt);
    expect(await resolveSessionUserId(replacement)).toBe(userId);
  });

  it("fails closed when a revoked account generation key is missing, even after a new login", async () => {
    const userId = accountId();
    const revoked = tokenHash();
    remember(userId, revoked);
    const expiresAt = new Date(Date.now() + 60_000);
    await issueSession(userId, revoked, expiresAt);
    await revokeAccountSessions(userId);
    await control!.del(sessionStoreKeys.generationKey(userId));

    expect(await resolveSessionUserId(revoked)).toBeNull();

    const replacement = tokenHash();
    remember(userId, replacement);
    await issueSession(userId, replacement, expiresAt);
    expect(await resolveSessionUserId(revoked)).toBeNull();
    expect(await resolveSessionUserId(replacement)).toBe(userId);
  });

  it("fails closed without exposing Redis error details", async () => {
    const store = createSessionStore({
      eval: vi.fn().mockRejectedValue(new Error("private connection detail")),
    } as never);

    await expect(store.resolveSessionUserId(tokenHash())).rejects.toMatchObject(
      {
        status: 503,
        message: "Authentication service unavailable",
      },
    );
  });
});
