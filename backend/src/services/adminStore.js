// Admin ke liye account, chat list aur audit records padho. Delete transaction bhi yahin hai.
import mongoose from "mongoose";
import AdminLog from "../models/AdminLog.js";
import Chat from "../models/Chat.js";
import User from "../models/User.js";
import { listChats, clearContent } from "./chatStore.js";
import { userById } from "./users.js";

// Request ki audit entry save karo.
export const audit = (entry) => AdminLog.create(entry);

// Transaction ke andar account aur sirf uski chats ka data hatao.
export async function cascadeUser(id, session, users = User, chats = Chat, clear = clearContent) {
  const removed = await users.deleteOne({ _id: id }, { session });
  if (!removed.deletedCount) return null;
  const owned = await chats.find({ userId: id }, "chatId", { session }).lean();
  for (const { chatId } of owned) await clear(chatId, session);
  await chats.deleteMany({ userId: id }, { session });
  return { ok: true };
}

// Kisi step mein dikkat aaye toh poora delete rollback karo.
export function deleteUser(id) {
  return mongoose.connection.transaction((session) => cascadeUser(id, session));
}

// Support ke liye chat ID se record lo, user ki history alag route se aayegi.
export const adminChat = (chatId) => Chat.findOne({ chatId }, "userId chatId").lean();

// Admin ko file metadata do, internal hash aur revision chhupao.
function chatSummary(chat) {
  return {
    chatId: chat.chatId,
    title: chat.title,
    userId: chat.userId,
    updatedAt: chat.updatedAt,
    document: chat.document ? { name: chat.document.name, pages: chat.document.pages } : null,
    messageCount: chat.messageCount ?? 0,
  };
}

// Account ki public details mein current chat aur message counts jodo.
function userSummary(user, chats) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt ?? null,
    status: user.blocked ? "blocked" : "active",
    chatCount: chats.length,
    messageCount: chats.reduce((n, chat) => n + (chat.messageCount ?? 0), 0),
  };
}

// Ek user ki details aur dono chats ek saath do.
export async function adminUser(id) {
  const user = await userById(id);
  if (!user) return null;
  const chats = await listChats(id);
  return { ...userSummary(user, chats), chats: chats.map(chatSummary) };
}

// Literal search rakho. Har page ke owners ya chats ko ek batch mein laao.
export async function adminList(kind, { page, limit, search }) {
  const pattern = new RegExp(search.replace(/[.*+?^$()|[\]\\]/g, "\\$&"), "i");
  const users = kind === "users";
  const logs = kind === "logs";
  let model = Chat;
  if (users) model = User;
  if (logs) model = AdminLog;
  const fields = users ? ["name", "email"] : ["title", "document.name"];
  const filter = search && !logs ? { $or: fields.map((key) => ({ [key]: pattern })) } : {};
  const sort = logs ? { timestamp: -1, _id: -1 } : { _id: -1 };
  const [total, rows] = await Promise.all([
    model.countDocuments(filter),
    model
      .find(filter)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
  ]);
  let items = rows;
  if (users) items = await usersWithCounts(rows);
  if (kind === "chats") items = await chatsWithOwners(rows);
  return { items, total, page, limit };
}

// Page ke accounts ke liye ek hi query mein chat counts laao.
async function usersWithCounts(rows) {
  const chats = await Chat.find(
    { userId: { $in: rows.map((row) => String(row._id)) } },
    "userId messageCount",
  ).lean();
  const summaries = [];
  for (const user of rows) {
    const owned = chats.filter((chat) => chat.userId === String(user._id));
    summaries.push(userSummary(user, owned));
  }
  return summaries;
}

// Chat list mein email aur naam jodo, password hash nahi.
async function chatsWithOwners(rows) {
  const ids = rows.map((row) => row.userId).filter((id) => mongoose.isObjectIdOrHexString(id));
  const owners = await User.find({ _id: { $in: ids } }, "name email").lean();
  return rows.map((chat) => {
    const owner = owners.find((user) => String(user._id) === chat.userId);
    return { ...chatSummary(chat), owner: owner ? { name: owner.name, email: owner.email } : null };
  });
}
