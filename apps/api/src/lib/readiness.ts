import { Pool } from "pg";

// A separate, single-connection pool keeps probes bounded even when the
// application pool is busy. Both connection establishment and SQL are timed.
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
  connectionTimeoutMillis: 2000,
  query_timeout: 2000,
  statement_timeout: 2000,
  idleTimeoutMillis: 10000,
});
pool.on("error", () => {
  // An idle connection failure is reported by the next probe, without leaking
  // connection details or terminating the HTTP process.
});

let pending: Promise<void> | undefined;
export function checkDatabaseReady(): Promise<void> {
  // Concurrent health checks share one probe instead of growing a queue.
  pending ??= pool
    .query("SELECT 1")
    .then(() => {})
    .finally(() => {
      pending = undefined;
    });
  return pending;
}

export async function disconnectReadiness() {
  await pool.end();
}
