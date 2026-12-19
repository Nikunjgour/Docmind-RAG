// Admin ke HTTP input ko service tak pahunchao aur JSON bhejo.
import * as admin from "../services/admin.js";
import { login as adminLogin } from "../services/adminAuth.js";

// Login input aur IP se admin session lo.
export async function login(req, res) {
  res.json(await adminLogin(req.body ?? {}, req.ip, req.app.locals));
}

// Har protected action ka result audit ke baad JSON mein bhejo.
async function send(req, res, action, work) {
  const result = await admin.perform(req.app.locals.db, req.ip, action, req.params, work);
  res.json(result);
}

// Dashboard ke counts bhejo.
export function stats(req, res) {
  return send(req, res, "stats", (db) => db.adminStats());
}

// Service health bhejo.
export function system(req, res) {
  return send(req, res, "system", (db) => db.adminSystem());
}

// logs ka requested page bhejo.
export function logs(req, res) {
  return send(req, res, "logs", (db) => admin.list(db, "logs", req.query));
}

// users ka requested page bhejo.
export function users(req, res) {
  return send(req, res, "users", (db) => admin.list(db, "users", req.query));
}

// chats ka requested page bhejo.
export function chats(req, res) {
  return send(req, res, "chats", (db) => admin.list(db, "chats", req.query));
}

// User aur uski chats bhejo.
export function user(req, res) {
  return send(req, res, "user.detail", (db) => db.adminUser(req.params.id));
}

// Chat ki support history bhejo.
export function messages(req, res) {
  return send(req, res, "chat.messages", (db) => admin.messages(db, req.params.chatId));
}

// Selected account ko block karke status bhejo.
export function block(req, res) {
  return send(req, res, "user.block", (db) => db.setBlocked(req.params.id, true));
}

// Selected account ko unblock karke status bhejo.
export function unblock(req, res) {
  return send(req, res, "user.unblock", (db) => db.setBlocked(req.params.id, false));
}

// User ki ID aur naya password service ko do.
export function reset(req, res) {
  return send(req, res, "user.reset", (db) => admin.reset(db, req.params.id, req.body?.password));
}

// Account delete ka result bhejo.
export function deleteUser(req, res) {
  return send(req, res, "user.delete", (db) => db.deleteUser(req.params.id));
}

// Chat delete ka result bhejo.
export function deleteChat(req, res) {
  return send(req, res, "chat.delete", (db) => admin.deleteChat(db, req.params.chatId));
}
