import { compare, hash, truncates } from "bcryptjs";
import { badRequest } from "../errors.js";

// Version the validation policy as well as the hash, so existing bcrypt accounts
// remain usable while new credentials cannot authenticate through truncation.
const prefix = "bcrypt72:";
export async function hashPassword(password: string) {
  if (truncates(password))
    throw badRequest("Mật khẩu không được vượt quá 72 byte UTF-8");
  return prefix + (await hash(password, 10));
}
export async function verifyPassword(password: string, encoded: string) {
  if (encoded.startsWith(prefix)) {
    if (truncates(password)) return false;
    return compare(password, encoded.slice(prefix.length));
  }
  return compare(password, encoded);
}
