const connectionCodes = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ENOTFOUND",
  "P1001",
  "P1002",
  "P1017",
  "53300",
  "57P03",
]);

export function isDatabaseConnectionError(error: unknown): boolean {
  const seen = new Set<object>();
  let current = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const candidate = current as {
      code?: unknown;
      message?: unknown;
      cause?: unknown;
    };
    if (
      typeof candidate.code === "string" &&
      connectionCodes.has(candidate.code)
    )
      return true;
    if (
      candidate.code === "P2028" &&
      typeof candidate.message === "string" &&
      candidate.message.includes("Unable to start a transaction")
    )
      return true;
    current = candidate.cause;
  }
  return false;
}
