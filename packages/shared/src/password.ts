import { z } from "zod";

// bcrypt's input limit is bytes, not JavaScript string length. This schema is
// for newly established credentials; legacy login verification stays compatible.
export const newPasswordSchema = z
  .string()
  .min(8, "Mật khẩu phải có ít nhất 8 ký tự")
  .max(72, "Mật khẩu không được vượt quá 72 byte UTF-8")
  .refine(
    (value) => new TextEncoder().encode(value).length <= 72,
    "Mật khẩu không được vượt quá 72 byte UTF-8",
  );
