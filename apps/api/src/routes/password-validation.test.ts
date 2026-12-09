import { describe, expect, it } from "vitest";
import { registerSchema, changePasswordSchema, loginSchema } from "@app/shared";

describe("new credential byte limits", () => {
  const registration = (password: string) =>
    registerSchema.safeParse({
      displayName: "Fixture",
      email: "fixture@example.test",
      password,
      confirmPassword: password,
    });
  const change = (newPassword: string) =>
    changePasswordSchema.safeParse({
      oldPassword: "OldPassword1",
      newPassword,
    });
  it.each(["a".repeat(73), "あ".repeat(24) + "A", "𠮷".repeat(19)])(
    "rejects passwords bcrypt would truncate in both creation paths",
    (password) => {
      expect(registration(password).success).toBe(false);
      expect(change(password).success).toBe(false);
    },
  );
  it.each(["a".repeat(72), "あ".repeat(24), "𠮷".repeat(18), "ValidPassword1"])(
    "accepts supported credentials at UTF-8 boundaries",
    (password) => {
      expect(registration(password).success).toBe(true);
      expect(change(password).success).toBe(true);
      expect(
        loginSchema.safeParse({ email: "fixture@example.test", password })
          .success,
      ).toBe(true);
    },
  );
  it("does not lock out existing Unicode bcrypt accounts through stricter login validation", () => {
    expect(
      loginSchema.safeParse({
        email: "fixture@example.test",
        password: "あ".repeat(24) + "A",
      }).success,
    ).toBe(true);
  });
});
