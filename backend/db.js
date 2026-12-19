import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

// Email unique rahegi aur normal queries mein password hash nahi aayega.
const User = mongoose.model("User", new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  blocked: { type: Boolean, default: false, index: true },
  lastLoginAt: { type: Date, index: true },
  tokenVersion: { type: Number, default: 0 },
  chatSequence: Number,
  passwordHash: { type: String, required: true, select: false },
  createdAt: { type: Date, default: Date.now, index: true },
}));

// Signup ke validated fields se naya account banao.
export const createUser = fields => User.create(fields);
// Sirf login mein email ke saath hash bhi chahiye.
export const userByEmail = email => User.findOne({ email }).select("+passwordHash").lean();
// JWT ke ID se active profile laao.
export const userById = id => User.findById(id).lean();

// Chat ke ID aur file revision se text aur vectors alag rakho.
const Chunk = mongoose.model("Chunk", new mongoose.Schema({
  chatId: { type: String, index: true }, source: String, page: Number, content: String, embedding: [Number], revision: String,
}));
const Page = mongoose.model("Page", new mongoose.Schema({
  chatId: { type: String, index: true }, page: Number, text: String, revision: String,
}));
const Chat = mongoose.model("Chat", new mongoose.Schema({
  _id: String, chatId: { type: String, index: true }, userId: { type: String, required: true, index: true }, title: String,
  messageCount: { type: Number, default: 0 }, toolCounts: { type: Map, of: Number },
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
  await prepareCounts();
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
  // Account delete ke saath race ho toh orphan chat mat banao. Eval ka user temporary hai.
  const data = { _id, userId, chatId: randomUUID(), title: "New chat" };
  if (userId.startsWith("eval-")) return (await Chat.create(data)).toObject();
  return mongoose.connection.transaction(async session => {
    const owner = await User.updateOne({ _id: userId, blocked: { $ne: true } },
      { $inc: { chatSequence: 1 } }, { session });
    if (!owner.matchedCount) throw new Error("Account unavailable");
    return (await Chat.create([data], { session }))[0].toObject();
  });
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
async function updateChat(chat, changes, session, increments = {}) {
  const updated = await Chat.findOneAndUpdate({
    userId: chat.userId, chatId: chat.chatId,
    "document.revision": chat.document?.revision ?? null,
  }, { $set: changes, $inc: increments }, { session, returnDocument: "after" }).lean();
  if (!updated) throw new Error("Chat changed during write");
  return updated;
}

// Nayi file aur uska text save karo, failure par transaction rollback hoga.
export function replaceDocument(chat, document, pages = [], chunks = []) {
  return mongoose.connection.transaction(async session => {
    const updated = await updateChat(chat, { document, messageCount: 0, toolCounts: {}, title: document?.name ?? "New chat" }, session);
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
    // Sirf complete turn ke do messages aur istemaal hue tools gino.
    const increments = { messageCount: 2 };
    for (const tool of toolsUsed ?? []) {
      const key = "toolCounts." + tool;
      increments[key] = (increments[key] ?? 0) + 1;
    }
    const updated = await updateChat(chat, { title }, session, increments);
    await Session.updateOne({ _id: chat.chatId }, { $push: { messages: { $each: [
      { role: "user", text: message }, { role: "model", text: answer, mode, sources, toolsUsed },
    ] } } }, { upsert: true, session });
    return updated;
  });
}

// Admin ka naam ya password store nahi hota. Log mein sirf action ki metadata hai.
const AdminLog = mongoose.model("AdminLog", new mongoose.Schema({
  action: String, target: String, timestamp: { type: Date, index: true }, ip: String,
}), "adminLogs");

// Request ki audit entry save karo.
export const audit = entry => AdminLog.create(entry);

// Sahi aur abhi bhi valid password par hi login ka time badlo.
export async function recordLogin(id, passwordHash) {
  const result = await User.updateOne({ _id: id, passwordHash, blocked: { $ne: true } },
    { $set: { lastLoginAt: new Date() } });
  return result.matchedCount > 0;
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
    await Chat.updateOne({ ...missing, _id: chat._id, updatedAt: chat.updatedAt },
      { $set: { messageCount: messages.length, toolCounts } }, { timestamps: false });
  }
}

// Block flag badlo aur sirf status do.
export async function setBlocked(id, blocked) {
  const result = await User.updateOne({ _id: id }, { $set: { blocked } });
  return result.matchedCount ? { blocked } : null;
}

// Hash badalne par purane login tokens bhi expire karo.
export async function resetPassword(id, passwordHash) {
  const result = await User.updateOne({ _id: id }, { $set: { passwordHash }, $inc: { tokenVersion: 1 } });
  return result.matchedCount ? { ok: true } : null;
}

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
  return mongoose.connection.transaction(session => cascadeUser(id, session));
}

// Support ke liye chat ID se record lo, user ki history alag route se aayegi.
export const adminChat = chatId => Chat.findOne({ chatId }, "userId chatId").lean();

// Admin ko file metadata do, internal hash aur revision chhupao.
function chatSummary(chat) {
  return { chatId: chat.chatId, title: chat.title, userId: chat.userId, updatedAt: chat.updatedAt,
    document: chat.document ? { name: chat.document.name, pages: chat.document.pages } : null,
    messageCount: chat.messageCount ?? 0 };
}

// Account ki public details mein current chat aur message counts jodo.
function userSummary(user, chats) {
  return { id: String(user._id), name: user.name, email: user.email, createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt ?? null, status: user.blocked ? "blocked" : "active",
    chatCount: chats.length, messageCount: chats.reduce((n, chat) => n + (chat.messageCount ?? 0), 0) };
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
  const model = users ? User : logs ? AdminLog : Chat;
  const fields = users ? ["name", "email"] : ["title", "document.name"];
  const filter = search && !logs ? { $or: fields.map(key => ({ [key]: pattern })) } : {};
  const sort = logs ? { timestamp: -1, _id: -1 } : { _id: -1 };
  const [total, rows] = await Promise.all([
    model.countDocuments(filter), model.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).lean(),
  ]);
  let items = rows;
  if (users) {
    const chats = await Chat.find({ userId: { $in: rows.map(row => String(row._id)) } }, "userId messageCount").lean();
    items = rows.map(user => userSummary(user, chats.filter(chat => chat.userId === String(user._id))));
  } else if (!logs) {
    const ids = rows.map(row => row.userId).filter(id => mongoose.isObjectIdOrHexString(id));
    const owners = await User.find({ _id: { $in: ids } }, "name email").lean();
    items = rows.map(chat => {
      const owner = owners.find(user => String(user._id) === chat.userId);
      return { ...chatSummary(chat), owner: owner ? { name: owner.name, email: owner.email } : null };
    });
  }
  return { items, total, page, limit };
}

// UTC mein aaj aur pichhle 13 din rakho. Bina signup wale din bhi zero dikhao.
export function signupDays(now, rows) {
  return Array.from({ length: 14 }, (_, i) => {
    const date = new Date(now - (13 - i) * 86400000).toISOString().slice(0, 10);
    return { date, count: rows.find(row => row._id === date)?.count ?? 0 };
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

// Indexed login dates aur chhote chat counters se stats lo. Vectors aur history mat padho.
export async function adminStats() {
  const now = Date.now();
  const start = new Date(signupDays(now, [])[0].date);
  const collections = [User, Chat, Session, Page, Chunk, AdminLog];
  const [totalUsers, activeUsers, blockedUsers, signups, totals, usage, databaseBytes, counts] = await Promise.all([
    User.countDocuments().hint("_id_"),
    User.countDocuments({ lastLoginAt: { $gte: new Date(now - 7 * 86400000) } }),
    User.countDocuments({ blocked: true }),
    User.aggregate([{ $match: { createdAt: { $gte: start } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, count: { $sum: 1 } } }]),
    Chat.aggregate([{ $group: { _id: null, totalChats: { $sum: 1 }, totalMessages: { $sum: "$messageCount" },
      chatsWithDocuments: { $sum: { $cond: ["$document", 1, 0] } } } }]),
    Chat.aggregate([{ $project: { tools: { $objectToArray: "$toolCounts" } } }, { $unwind: "$tools" },
      { $group: { _id: "$tools.k", count: { $sum: "$tools.v" } } }]),
    databaseSize(), Promise.all(collections.map(model => model.estimatedDocumentCount())),
  ]);
  const { totalChats = 0, totalMessages = 0, chatsWithDocuments = 0 } = totals[0] ?? {};
  return { totalUsers, activeUsers, blockedUsers, totalChats, totalMessages, chatsWithDocuments,
    toolUsage: Object.fromEntries(usage.map(row => [row._id, row.count])),
    signups: signupDays(now, signups), databaseBytes,
    collections: Object.fromEntries(collections.map((model, i) => [model.collection.name, counts[i]])) };
}

// Existing index ka sirf status padho. Key ka value kabhi mat bhejo.
export async function adminSystem() {
  const mongoConnected = mongoose.connection.readyState === 1;
  let vectorQueryable = false;
  if (mongoConnected) {
    const indexes = await mongoose.connection.db.collection("chunks").listSearchIndexes(INDEX_NAME).toArray();
    vectorQueryable = Boolean(indexes[0]?.queryable);
  }
  return { mongoConnected, vectorQueryable, geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    nodeVersion: process.version, uptimeSeconds: Math.floor(process.uptime()) };
}
