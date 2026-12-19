// Mongo connection kholo, purane counters aur vector index ready karo.
import mongoose from "mongoose";
import User from "../models/User.js";
import Chunk from "../models/Chunk.js";
import Chat from "../models/Chat.js";
import Session from "../models/Session.js";
import { ensureVectorIndex } from "../services/vectorSearch.js";

// Env se Mongo connect karo aur email aur vector indexes ready hone do.
export async function connectDB() {
  await mongoose.connect(process.env.MONGODB_URI);
  await User.init();
  await prepareCounts();
  await Chunk.createCollection();
  await ensureVectorIndex(mongoose.connection.db.collection("chunks"));
  console.log("Vector index ready");
}

// Server ki requests khatam hone par Mongo connection band karo.
export function disconnectDB() {
  return mongoose.disconnect();
}

// Purani chats ke missing counters ek baar bharo. Text aur sources load mat karo.
async function prepareCounts() {
  const missing = { messageCount: { $exists: false }, userId: { $type: "string" } };
  for await (const chat of Chat.find(missing, "chatId updatedAt").lean().cursor()) {
    const row = await Session.findById(chat.chatId, "messages.role messages.toolsUsed").lean();
    const messages = row?.messages ?? [];
    const toolCounts = {};
    for (const message of messages) {
      for (const name of message.toolsUsed ?? []) toolCounts[name] = (toolCounts[name] ?? 0) + 1;
    }
    await Chat.updateOne(
      { ...missing, _id: chat._id, updatedAt: chat.updatedAt },
      { $set: { messageCount: messages.length, toolCounts } },
      { timestamps: false },
    );
  }
}
