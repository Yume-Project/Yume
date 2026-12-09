import { hash } from "bcryptjs";
import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./passwords.js";

describe("versioned bcrypt byte policy", () => {
  it("rejects suffixes beyond the byte limit when verifying newly set Unicode passwords", async () => {
    const password = "あ".repeat(24);
    const stored = await hashPassword(password);
    expect(await verifyPassword(password, stored)).toBe(true);
    expect(await verifyPassword(password + "A", stored)).toBe(false);
    expect(await verifyPassword("wrong-password", stored)).toBe(false);
    await expect(hashPassword(password + "A")).rejects.toMatchObject({
      status: 400,
    });
  });
  it("retains legacy bcrypt verification until the owner changes their password", async () => {
    const password = "あ".repeat(24) + "A";
    const stored = await hash(password, 4);
    expect(await verifyPassword(password, stored)).toBe(true);
    expect(await verifyPassword("wrong-password", stored)).toBe(false);
  });
});
