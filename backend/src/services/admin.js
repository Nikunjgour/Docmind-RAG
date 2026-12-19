// Admin ki requests ke liye ID, audit aur management rules sambhalo.
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { validPassword } from "./auth.js";
import { audit } from "./adminAuth.js";
import { RequestError } from "../utils/RequestError.js";

// Query se page aur chhoti search string lo, limit ko 50 tak rakho.
function filters(query) {
  const page = Math.min(1000000, Math.max(1, parseInt(query.page, 10) || 1));
  const limit = Math.min(50, Math.max(1, parseInt(query.limit, 10) || 20));
  const search = typeof query.search === "string" ? query.search.trim().slice(0, 100) : "";
  return { page, limit, search };
}

// User ID sahi ho tabhi action ka log likho. Missing record par 404 do.
export async function perform(db, ip, action, params, work) {
  const { id, chatId } = params;
  if (id && !/^[a-f\d]{24}$/i.test(id)) throw new RequestError("User not found.", 404);
  await audit(db, ip, action, id ?? chatId ?? "");
  const result = await work(db);
  if (result == null) throw new RequestError("Record not found.", 404);
  return result;
}

// Search aur page ko database ke filters mein badlo.
export function list(db, kind, query) {
  return db.adminList(kind, filters(query));
}

// Generated password sirf ek baar lautaao. DB mein keval hash rakho.
export async function reset(db, id, password) {
  const generated = password === undefined;
  if (generated) password = randomBytes(18).toString("base64url");
  if (!validPassword(password)) throw new RequestError("Use at least 8 characters and at most 72 bytes.");
  const hash = await bcrypt.hash(password, 12);
  const saved = await db.resetPassword(id, hash);
  if (!saved) return null;
  if (generated) return { ok: true, temporaryPassword: password };
  return { ok: true };
}

// Pehle chat dhoondo, phir read-only messages do.
export async function messages(db, chatId) {
  const chat = await db.adminChat(chatId);
  if (!chat) return null;
  return { messages: await db.history(chat.chatId) };
}

// Chat aur uske linked records delete karo.
export async function deleteChat(db, chatId) {
  const chat = await db.adminChat(chatId);
  if (!chat) return null;
  await db.deleteChat(chat);
  return { ok: true };
}
