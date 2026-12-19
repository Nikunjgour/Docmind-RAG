// Dashboard ke counts aur service health MongoDB se laao.
import mongoose from "mongoose";
import AdminLog from "../models/AdminLog.js";
import User from "../models/User.js";
import Chat from "../models/Chat.js";
import Session from "../models/Session.js";
import Page from "../models/Page.js";
import Chunk from "../models/Chunk.js";
import { INDEX_NAME } from "./vectorSearch.js";

// UTC mein aaj aur pichhle 13 din rakho. Bina signup wale din bhi zero dikhao.
export function signupDays(now, rows) {
  return Array.from({ length: 14 }, (_, i) => {
    const date = new Date(now - (13 - i) * 86400000).toISOString().slice(0, 10);
    return { date, count: rows.find((row) => row._id === date)?.count ?? 0 };
  });
}

// Database size ki permission na mile toh baaki dashboard dikhne do.
async function databaseSize() {
  try {
    return (await mongoose.connection.db.command({ dbStats: 1 })).dataSize ?? null;
  } catch {
    return null;
  }
}

// Registration dates ko UTC din ke hisaab se gino.
function signupCounts(start) {
  return User.aggregate([
    { $match: { createdAt: { $gte: start } } },
    { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, count: { $sum: 1 } } },
  ]);
}

// Chat ke counters se total messages aur file waali chats gino.
function chatCounts() {
  return Chat.aggregate([
    {
      $group: {
        _id: null,
        totalChats: { $sum: 1 },
        totalMessages: { $sum: "$messageCount" },
        chatsWithDocuments: { $sum: { $cond: ["$document", 1, 0] } },
      },
    },
  ]);
}

// Har tool ka naam aur uski total calls laao.
function toolCounts() {
  return Chat.aggregate([
    { $project: { tools: { $objectToArray: "$toolCounts" } } },
    { $unwind: "$tools" },
    { $group: { _id: "$tools.k", count: { $sum: "$tools.v" } } },
  ]);
}

// Indexed login dates aur chhote chat counters se stats lo. Vectors aur history mat padho.
export async function adminStats() {
  const now = Date.now();
  const start = new Date(signupDays(now, [])[0].date);
  const collections = [User, Chat, Session, Page, Chunk, AdminLog];
  const [totalUsers, activeUsers, blockedUsers, signups, totals, usage, databaseBytes, counts] =
    await Promise.all([
      User.countDocuments().hint("_id_"),
      User.countDocuments({ lastLoginAt: { $gte: new Date(now - 7 * 86400000) } }),
      User.countDocuments({ blocked: true }),
      signupCounts(start),
      chatCounts(),
      toolCounts(),
      databaseSize(),
      Promise.all(collections.map((model) => model.estimatedDocumentCount())),
    ]);
  const { totalChats = 0, totalMessages = 0, chatsWithDocuments = 0 } = totals[0] ?? {};
  return {
    totalUsers,
    activeUsers,
    blockedUsers,
    totalChats,
    totalMessages,
    chatsWithDocuments,
    toolUsage: Object.fromEntries(usage.map((row) => [row._id, row.count])),
    signups: signupDays(now, signups),
    databaseBytes,
    collections: Object.fromEntries(collections.map((model, i) => [model.collection.name, counts[i]])),
  };
}

// Existing index ka sirf status padho. Key ka value kabhi mat bhejo.
export async function adminSystem() {
  const mongoConnected = mongoose.connection.readyState === 1;
  let vectorQueryable = false;
  if (mongoConnected) {
    const indexes = await mongoose.connection.db.collection("chunks").listSearchIndexes(INDEX_NAME).toArray();
    vectorQueryable = Boolean(indexes[0]?.queryable);
  }
  return {
    mongoConnected,
    vectorQueryable,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    nodeVersion: process.version,
    uptimeSeconds: Math.floor(process.uptime()),
  };
}
