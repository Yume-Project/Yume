import type { Redis } from "ioredis";
import { AppError } from "../errors.js";
import { redis } from "./redis.js";

const prefix = "yume:session:v1:";
const maxSessionTtlMs = 7 * 24 * 60 * 60 * 1000;

const issueScript = `
local generation = redis.call('GET', KEYS[2]) or '0'
redis.call('SET', KEYS[2], generation, 'PX', tonumber(ARGV[2]) + 1000)
redis.call('SET', KEYS[1], ARGV[1] .. ':' .. generation, 'PX', ARGV[2])
return 1
`;

const logoutScript = `
return redis.call('DEL', KEYS[1])
`;

const revokeAccountScript = `
local generation = redis.call('INCR', KEYS[1])
redis.call('PEXPIRE', KEYS[1], ARGV[1])
return generation
`;

const unavailable = () =>
  new AppError(503, "INTERNAL", "Authentication service unavailable");

function sessionKey(tokenHash: string) {
  return `${prefix}token:${tokenHash}`;
}

function generationKey(userId: number) {
  return `${prefix}user:${userId}:generation`;
}

function validateTokenHash(tokenHash: string) {
  if (!/^[a-f0-9]{64}$/.test(tokenHash))
    throw new TypeError("Invalid session token hash");
}

export function createSessionStore(client: Pick<Redis, "eval" | "get">) {
  return {
    async issueSession(userId: number, tokenHash: string, expiresAt: Date) {
      validateTokenHash(tokenHash);
      const ttlMs = Math.ceil(expiresAt.getTime() - Date.now());
      if (
        !Number.isSafeInteger(userId) ||
        userId <= 0 ||
        !Number.isSafeInteger(ttlMs) ||
        ttlMs < 1 ||
        ttlMs > maxSessionTtlMs
      )
        throw new TypeError("Invalid session lifetime");
      try {
        const result = await client.eval(
          issueScript,
          2,
          sessionKey(tokenHash),
          generationKey(userId),
          String(userId),
          String(ttlMs),
        );
        if (result !== 1) throw unavailable();
      } catch {
        throw unavailable();
      }
    },

    async resolveSessionUserId(tokenHash: string) {
      validateTokenHash(tokenHash);
      try {
        const session = await client.get(sessionKey(tokenHash));
        if (!session) return null;
        const match = /^(\d+):(\d+)$/.exec(session);
        if (!match) return null;
        const userId = Number(match[1]);
        if (!Number.isSafeInteger(userId) || userId <= 0) return null;
        const generation = (await client.get(generationKey(userId))) ?? "0";
        return match[2] === generation ? userId : null;
      } catch {
        throw unavailable();
      }
    },

    async removeSession(tokenHash: string) {
      validateTokenHash(tokenHash);
      try {
        await client.eval(logoutScript, 1, sessionKey(tokenHash));
      } catch {
        throw unavailable();
      }
    },

    async revokeAccountSessions(userId: number) {
      if (!Number.isSafeInteger(userId) || userId <= 0)
        throw new TypeError("Invalid account ID");
      try {
        const result: unknown = await client.eval(
          revokeAccountScript,
          1,
          generationKey(userId),
          String(maxSessionTtlMs + 1000),
        );
        if (typeof result !== "number" || !Number.isSafeInteger(result))
          throw unavailable();
      } catch {
        throw unavailable();
      }
    },
  };
}

const store = createSessionStore(redis);
export const issueSession = (
  userId: number,
  tokenHash: string,
  expiresAt: Date,
) => store.issueSession(userId, tokenHash, expiresAt);
export const resolveSessionUserId = (tokenHash: string) =>
  store.resolveSessionUserId(tokenHash);
export const removeSession = (tokenHash: string) =>
  store.removeSession(tokenHash);
export const revokeAccountSessions = (userId: number) =>
  store.revokeAccountSessions(userId);

export const sessionStoreKeys = { prefix, generationKey, sessionKey };
