import { Redis } from "ioredis";

const testing = process.env.NODE_ENV === "test";
const redisUrl = testing
  ? (process.env.SESSION_STORE_TEST_REDIS_URL ?? "redis://127.0.0.1:6379")
  : process.env.REDIS_URL;
if (!redisUrl) throw new Error("REDIS_URL is not configured.");
if (
  testing &&
  !["127.0.0.1", "localhost", "::1"].includes(new URL(redisUrl).hostname)
)
  throw new Error("Tests require a loopback Redis URL.");

export const redis = new Redis(redisUrl, {
  connectTimeout: 2_000,
  commandTimeout: 2_000,
  enableOfflineQueue: false,
  maxRetriesPerRequest: 1,
  retryStrategy: (attempt) => Math.min(attempt * 100, 1_000),
});

redis.on("error", () => undefined);
