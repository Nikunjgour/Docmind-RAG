// File upload aur removal ka HTTP request service tak bhejo.
import { accessChat } from "../middleware/chatAccess.js";
import { indexFile, remove } from "../services/documents.js";

// Multer ki file lo aur client juda rahe tab tak result bhejo.
export async function upload(req, res) {
  const { db, ai } = req.app.locals;
  const result = await accessChat(req, (chat) => indexFile(req.file, chat, db, ai, () => res.destroyed));
  if (result) res.json(result);
}

// File hatne ke baad updated chat bhejo.
export async function removeDocument(req, res) {
  const result = await accessChat(req, (chat) => remove(req.app.locals.db, chat));
  res.json(result);
}
