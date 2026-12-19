// Multer se ek file memory mein padho. File ka size 10 MB tak rakho.
import multer from "multer";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 0 },
});

export const readFile = upload.single("file");
