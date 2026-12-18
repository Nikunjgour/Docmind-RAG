import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

const Chunk = mongoose.model("Chunk", new mongoose.Schema({
  chatId: String, source: String, page: Number, content: String, embedding: [Number], revision: String,
}));
const Page = mongoose.model("Page", new mongoose.Schema({
  chatId: String, page: Number, text: String, revision: String,
}));
const Chat = mongoose.model("Chat", new mongoose.Schema({
  _id: String, chatId: String, clientId: String, title: String,
  document: { type: { _id: false, name: String, pages: Number, hash: String, revision: String }, default: null },
}, { timestamps: true }));
const Session = mongoose.model("Session", new mongoose.Schema({
  _id: String, messages: [{
    _id: false, role: String, text: String, mode: String,
    toolsUsed: { type: [String], default: undefined },
    sources: { type: [mongoose.Schema.Types.Mixed], default: undefined },
  }],
}));
const INDEX_NAME = "chunks_vector_index";
const fields = [
  { type: "vector", path: "embedding", numDimensions: 768, similarity: "cosine" },
  { type: "filter", path: "chatId" },
];

function matches(index) {
  const actual = index.latestDefinition?.fields ?? index.definition?.fields;
  return actual?.length === fields.length && fields.every(required =>
    actual.some(field => Object.entries(required).every(([key, value]) => field[key] === value)));
}

export async function ensureVectorIndex(collection, pause = sleep) {
  const inspect = async () => (await collection.listSearchIndexes(INDEX_NAME).toArray())[0];
  let index = await inspect();
  if (index && index.status !== "DELETING" && !matches(index)) {
    console.log("Rebuilding chunks_vector_index with the chatId filter…");
    await collection.dropSearchIndex(INDEX_NAME);
    index = await inspect();
  }
  if (index && (index.status === "DELETING" || !matches(index))) {
    for (let n = 0; index && n < 150; n++) {
      await pause(2000);
      index = await inspect();
    }
    if (index) throw new Error("Timed out waiting for the old vector index to disappear.");
  }
  if (!index) {
    await collection.createSearchIndex({ name: INDEX_NAME, type: "vectorSearch", definition: { fields } });
  }
  for (let n = 0; n < 300; n++) {
    const current = await inspect();
    if (current?.status === "FAILED") throw new Error("Atlas vector index build failed.");
    if (current?.queryable && matches(current)) return;
    await pause(2000);
  }
  throw new Error("Timed out waiting for chunks_vector_index to become queryable.");
}

export async function connectDB() {
  await mongoose.connect(process.env.MONGODB_URI);
  await Chunk.createCollection();
  await ensureVectorIndex(mongoose.connection.db.collection("chunks"));
  console.log("Vector index ready");
}

export function listChats(clientId) {
  return Chat.find({ clientId }).sort({ createdAt: 1 }).lean();
}

export function findChat(clientId, chatId) {
  return Chat.findOne({ clientId, chatId }).lean();
}

// Two possible MongoDB keys per browser enforce the limit without a new index.
// Each reuse gets a fresh chatId so old links can never address a new chat.
export async function createChat(clientId, chats) {
  const first = clientId + ":1";
  const _id = chats.some(chat => chat._id === first) ? clientId + ":2" : first;
  return (await Chat.create({ _id, clientId, chatId: randomUUID(), title: "New chat" })).toObject();
}

async function clearContent(chatId, session) {
  await Chunk.deleteMany({ chatId }, { session });
  await Page.deleteMany({ chatId }, { session });
  await Session.deleteOne({ _id: chatId }, { session });
}

export function deleteChat({ clientId, chatId }) {
  return mongoose.connection.transaction(async session => {
    await clearContent(chatId, session);
    await Chat.deleteOne({ clientId, chatId }, { session });
  });
}

async function updateChat(chat, changes, session) {
  const updated = await Chat.findOneAndUpdate({
    clientId: chat.clientId, chatId: chat.chatId,
    "document.revision": chat.document?.revision ?? null,
  }, { $set: changes }, { session, returnDocument: "after" }).lean();
  if (!updated) throw new Error("Chat changed during write");
  return updated;
}

export function replaceDocument(chat, document, pages = [], chunks = []) {
  return mongoose.connection.transaction(async session => {
    const updated = await updateChat(chat, { document, title: document?.name ?? "New chat" }, session);
    await clearContent(chat.chatId, session);
    if (document) {
      await Page.insertMany(pages, { session });
      await Chunk.insertMany(chunks, { session });
    }
    return updated;
  });
}

export function readPages(chatId, revision, from, to) {
  return Page.find({ chatId, revision, page: { $gte: from, $lte: to } }, "page text -_id")
    .sort({ page: 1 }).lean();
}

export function searchChunks(queryVector, chatId, revision) {
  return Chunk.aggregate([
    { $vectorSearch: { index: INDEX_NAME, path: "embedding", queryVector,
      filter: { chatId: { $eq: chatId } }, numCandidates: 100, limit: 3 } },
    { $match: { chatId, revision } },
    { $project: { _id: 0, source: 1, page: 1, content: 1, score: { $meta: "vectorSearchScore" } } },
  ]);
}

export async function history(chatId, recent = false) {
  const projection = recent ? { messages: { $slice: -10 } } : {};
  return (await Session.findById(chatId, projection).lean())?.messages ?? [];
}

export function remember(chat, title, message, { answer, mode, sources, toolsUsed }) {
  return mongoose.connection.transaction(async session => {
    const updated = await updateChat(chat, { title }, session);
    await Session.updateOne({ _id: chat.chatId }, { $push: { messages: { $each: [
      { role: "user", text: message }, { role: "model", text: answer, mode, sources, toolsUsed },
    ] } } }, { upsert: true, session });
    return updated;
  });
}
