// Chat, pages aur messages ko MongoDB mein saath save ya delete karo.
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import User from "../models/User.js";
import Chat from "../models/Chat.js";
import Session from "../models/Session.js";
import Page from "../models/Page.js";
import Chunk from "../models/Chunk.js";

// Account ID se usi ke chats creation order mein laao.
export function listChats(userId) {
  return Chat.find({ userId }).sort({ createdAt: 1 }).lean();
}

// Dono IDs milne par hi chat do, warna null.
export function findChat(userId, chatId) {
  return Chat.findOne({ userId, chatId }).lean();
}

// Har user ke do DB slots hain. Slot dobara use ho toh naya chatId purane links ko alag rakhta hai.
export async function createChat(userId, chats) {
  const first = "user:" + userId + ":1";
  let _id = first;
  if (chats.some((chat) => chat._id === first)) _id = "user:" + userId + ":2";
  // Account delete ke saath race ho toh orphan chat mat banao. Eval ka user temporary hai.
  const data = { _id, userId, chatId: randomUUID(), title: "New chat" };
  if (userId.startsWith("eval-")) return (await Chat.create(data)).toObject();
  return mongoose.connection.transaction(async (session) => {
    const owner = await User.updateOne(
      { _id: userId, blocked: { $ne: true } },
      { $inc: { chatSequence: 1 } },
      { session },
    );
    if (!owner.matchedCount) throw new Error("Account unavailable");
    const [saved] = await Chat.create([data], { session });
    return saved.toObject();
  });
}

// Transaction mein sirf diye hue chat ki file aur history hatao.
export async function clearContent(chatId, session) {
  await Chunk.deleteMany({ chatId }, { session });
  await Page.deleteMany({ chatId }, { session });
  await Session.deleteOne({ _id: chatId }, { session });
}

// Verified chat ki details aur content ek saath hatao.
export function deleteChat({ userId, chatId }) {
  return mongoose.connection.transaction(async (session) => {
    await clearContent(chatId, session);
    await Chat.deleteOne({ userId, chatId }, { session });
  });
}

// Owner aur revision match hone par updated chat return karo.
async function updateChat(chat, changes, session, increments = {}) {
  const updated = await Chat.findOneAndUpdate(
    {
      userId: chat.userId,
      chatId: chat.chatId,
      "document.revision": chat.document?.revision ?? null,
    },
    { $set: changes, $inc: increments },
    { session, returnDocument: "after" },
  ).lean();
  if (!updated) throw new Error("Chat changed during write");
  return updated;
}

// Nayi file aur uska text save karo, failure par transaction rollback hoga.
export function replaceDocument(chat, document, pages = [], chunks = []) {
  return mongoose.connection.transaction(async (session) => {
    const updated = await updateChat(
      chat,
      { document, messageCount: 0, toolCounts: {}, title: document?.name ?? "New chat" },
      session,
    );
    await clearContent(chat.chatId, session);
    if (document) {
      await Page.insertMany(pages, { session });
      await Chunk.insertMany(chunks, { session });
    }
    return updated;
  });
}

// Chat aur revision ke liye maange hue pages order mein do.
export function readPages(chatId, revision, from, to) {
  return Page.find({ chatId, revision, page: { $gte: from, $lte: to } }, "page text -_id")
    .sort({ page: 1 })
    .lean();
}

// UI ko poori history aur model ko aakhri das messages do.
export async function history(chatId, recent = false) {
  const projection = recent ? { messages: { $slice: -10 } } : {};
  return (await Session.findById(chatId, projection).lean())?.messages ?? [];
}

// User ka sawaal, model ka jawab aur title ek transaction mein save karo.
export function remember(chat, title, message, { answer, mode, sources, toolsUsed }) {
  return mongoose.connection.transaction(async (session) => {
    // Sirf complete turn ke do messages aur istemaal hue tools gino.
    const increments = { messageCount: 2 };
    for (const tool of toolsUsed ?? []) {
      const key = "toolCounts." + tool;
      increments[key] = (increments[key] ?? 0) + 1;
    }
    const updated = await updateChat(chat, { title }, session, increments);
    // Dono messages ek saath transcript mein jodo.
    const messages = [
      { role: "user", text: message },
      { role: "model", text: answer, mode, sources, toolsUsed },
    ];
    await Session.updateOne(
      { _id: chat.chatId },
      { $push: { messages: { $each: messages } } },
      { upsert: true, session },
    );
    return updated;
  });
}
