import { z } from "zod";
import { newPasswordSchema } from "./password.js";

export * from "./errors.js";
export * from "./users.js";
export * from "./profile.js";
export * from "./notifications.js";
export * from "./kanji.js";
export * from "./words.js";
export * from "./flashcards.js";
export * from "./grammar.js";
export * from "./bulk-jlpt.js";
export * from "./reading.js";

export const healthResponseSchema = z.object({ status: z.literal("ok") });
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const registerSchema = z
  .object({
    displayName: z.string().trim().min(1, "Vui lòng nhập họ tên").max(100),
    email: z.string().trim().email("Email không hợp lệ").max(255),
    password: newPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Mật khẩu xác nhận không khớp",
    path: ["confirmPassword"],
  });

export type RegisterInput = z.infer<typeof registerSchema>;

export const verificationRequestSchema = z.object({
  email: z.string().trim().email("Email không hợp lệ").max(255),
});

export type VerificationRequestInput = z.infer<
  typeof verificationRequestSchema
>;

export const verificationConfirmSchema = z.object({
  token: z.string().trim().min(1, "Token không được để trống"),
});

export type VerificationConfirmInput = z.infer<
  typeof verificationConfirmSchema
>;

export const loginSchema = z.object({
  email: z.string().trim().email("Email không hợp lệ").max(255),
  password: z.string().min(1, "Vui lòng nhập mật khẩu").max(72),
});

export type LoginInput = z.infer<typeof loginSchema>;
export * from "./content-import.js";

export * from "./admin-audit.js";

export { authUserSchema, type AuthUser } from "./auth-user.js";

export * from "./pagination.js";
