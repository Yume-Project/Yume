import { z } from "zod";
import { newPasswordSchema } from "./password.js";

export const updateProfileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, "Tên hiển thị không được để trống")
    .max(50, "Tên hiển thị tối đa 50 ký tự"),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export type ProfileResponse = {
  id: number;
  email: string;
  displayName: string;
  role: "USER" | "ADMIN";
  status: "ACTIVE" | "LOCKED";
  avatarKey: string | null;
  createdAt: string;
};

export const changePasswordSchema = z.object({
  oldPassword: z.string().min(1, "Mật khẩu cũ không được để trống"),
  newPassword: newPasswordSchema,
});

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
