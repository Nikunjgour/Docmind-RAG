import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

// Email unique rahegi aur normal queries mein password hash nahi aayega.
const User = mongoose.model("User", new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  createdAt: { type: Date, default: Date.now },
}));

// Signup ke validated fields se naya account banao.
export const createUser = fields => User.create(fields);
// Sirf login mein email ke saath hash bhi chahiye.
export const userByEmail = email => User.findOne({ email }).select("+passwordHash").lean();
// JWT ke ID se active profile laao.
export const userById = id => User.findById(id).lean();

// Chat ke ID aur file revision se text aur vectors alag rakho.
const Chunk = mongoose.model("Chunk", new mongoose.Schema({
  chatId: String, source: String, page: Number, content: String, embedding: [Number], revision: String,
}));
const Page = mongoose.model("Page", new mongoose.Schema({
  chatId: String, page: Number, text: String, revision: String,
}));
const Chat = mongoose.model("Chat", new mongoose.Schema({
  _id: String, chatId: String, userId: { type: String, required: true }, title: String,
  document: { type: { _id: false, name: String, pages: Number, hash: String, revision: String }, default: null },
}, { timestamps: true }));
const Session = mongoose.model("Session", new mongoose.Schema({
  _id: String, messages: [{
    _id: false, role: String, text: String, mode: String,
    toolsUsed: { type: [String], default: undefined },
    sources: { type: [mongoose.Schema.Types.Mixed], default: undefined },
  }],
}));
// Purana Atlas search index aur uski definition hi use karo.
const INDEX_NAME = "chunks_vector_index";
const fields = [
  { type: "vector", path: "embedding", numDimensions: 768, similarity: "cosine" },
  { type: "filter", path: "chatId" },
];

// Atlas ke fields ko expected definition se mila kar true ya false do.
function matches(index) {
  const actual = index.latestDefinition?.fields ?? index.definition?.fields;
  return actual?.length === fields.length && fields.every(required =>
    actual.some(field => Object.entries(required).every(([key, value]) => field[key] === value)));
}

// Collection ka existing index check karo aur queryable hone tak ruko.
export async function ensureVectorIndex(collection, pause = sleep) {
  // Naam se sirf isi index ki current state lo.
  const inspect = async () => (await collection.listSearchIndexes(INDEX_NAME).toArray())[0];
  let index = await inspect();
  // Definition purani ho tabhi usi naam ka index dobara banao.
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

// Env se Mongo connect karo aur email aur vector indexes ready hone do.
export async function connectDB() {
  await mongoose.connect(process.env.MONGODB_URI);
  await User.init();
  await Chunk.createCollection();
  await ensureVectorIndex(mongoose.connection.db.collection("chunks"));
  console.log("Vector index ready");
}

// Server ki requests khatam hone par Mongo connection band karo.
export function disconnectDB() {
  return mongoose.disconnect();
}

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
  const _id = chats.some(chat => chat._id === first) ? "user:" + userId + ":2" : first;
  return (await Chat.create({ _id, userId, chatId: randomUUID(), title: "New chat" })).toObject();
}

// Transaction mein sirf diye hue chat ki file aur history hatao.
async function clearContent(chatId, session) {
  await Chunk.deleteMany({ chatId }, { session });
  await Page.deleteMany({ chatId }, { session });
  await Session.deleteOne({ _id: chatId }, { session });
}

// Verified chat ki details aur content ek saath hatao.
export function deleteChat({ userId, chatId }) {
  return mongoose.connection.transaction(async session => {
    await clearContent(chatId, session);
    await Chat.deleteOne({ userId, chatId }, { session });
  });
}

// Owner aur revision match hone par updated chat return karo.
async function updateChat(chat, changes, session) {
  const updated = await Chat.findOneAndUpdate({
    userId: chat.userId, chatId: chat.chatId,
    "document.revision": chat.document?.revision ?? null,
  }, { $set: changes }, { session, returnDocument: "after" }).lean();
  if (!updated) throw new Error("Chat changed during write");
  return updated;
}

// Nayi file aur uska text save karo, failure par transaction rollback hoga.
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

// Chat aur revision ke liye maange hue pages order mein do.
export function readPages(chatId, revision, from, to) {
  return Page.find({ chatId, revision, page: { $gte: from, $lte: to } }, "page text -_id")
    .sort({ page: 1 }).lean();
}

// Query vector se isi chat ke sabse kareeb teen chunks do.
export function searchChunks(queryVector, chatId, revision) {
  return Chunk.aggregate([
    { $vectorSearch: { index: INDEX_NAME, path: "embedding", queryVector,
      filter: { chatId: { $eq: chatId } }, numCandidates: 100, limit: 3 } },
    { $match: { chatId, revision } },
    { $project: { _id: 0, source: 1, page: 1, content: 1, score: { $meta: "vectorSearchScore" } } },
  ]);
}

// UI ko poori history aur model ko aakhri das messages do.
export async function history(chatId, recent = false) {
  const projection = recent ? { messages: { $slice: -10 } } : {};
  return (await Session.findById(chatId, projection).lean())?.messages ?? [];
}

// User ka sawaal, model ka jawab aur title ek transaction mein save karo.
export function remember(chat, title, message, { answer, mode, sources, toolsUsed }) {
  return mongoose.connection.transaction(async session => {
    const updated = await updateChat(chat, { title }, session);
    await Session.updateOne({ _id: chat.chatId }, { $push: { messages: { $each: [
      { role: "user", text: message }, { role: "model", text: answer, mode, sources, toolsUsed },
    ] } } }, { upsert: true, session });
    return updated;
  });
}
