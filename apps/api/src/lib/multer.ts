import multer from "multer";
import { badRequest } from "../errors.js";

// Keep untrusted bytes out of the public upload directory.
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(badRequest("Chỉ chấp nhận file ảnh (jpeg, png, webp)"));
    }
  },
});
