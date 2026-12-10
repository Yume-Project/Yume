import { z } from "zod";
export const authUserSchema = z.object({
  id: z.number().int().positive(),
  displayName: z.string(),
  email: z.email(),
  role: z.enum(["USER", "ADMIN"]),
  avatarKey: z.string().nullable().optional(),
});
export type AuthUser = z.infer<typeof authUserSchema>;
