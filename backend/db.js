import mongoose from "mongoose";

const Chunk = mongoose.model("Chunk", new mongoose.Schema({
  source: String, page: Number, content: String, embedding: [Number], revision: String,
}));
const Page = mongoose.model("Page", new mongoose.Schema({
  page: Number, text: String, revision: String,
}));
const Document = mongoose.model("Document", new mongoose.Schema({
  _id: String, file: String, hash: String, pageCount: Number, chunksSaved: Number, revision: String,
}));
const Session = mongoose.model("Session", new mongoose.Schema({
  _id: String, revision: String, messages: [{ _id: false, role: String, text: String }],
}));
const INDEX_NAME = "chunks_vector_index";

export async function connectDB() {
  await mongoose.connect(process.env.MONGODB_URI);
  const collection = mongoose.connection.db.collection("chunks");
  const [index] = await collection.listSearchIndexes(INDEX_NAME).toArray();
  if (!index?.queryable) throw new Error("The existing vector index is missing or not ready.");
  console.log("Vector index ready");
}

export const current = () => Document.findById("current").lean();

// Prepare embeddings before deleting anything. A failed write rolls back the entire change.
export async function replaceDocument(info, pages, chunks) {
  await mongoose.connection.transaction(async (session) => {
    await Chunk.deleteMany({}, { session });
    await Page.deleteMany({}, { session });
    await Document.deleteMany({ _id: "current" }, { session });
    await Session.deleteMany({}, { session });
    if (!info) return;
    await Document.create([{ _id: "current", ...info }], { session });
    await Page.insertMany(pages, { session });
    await Chunk.insertMany(chunks, { session });
  });
}

export function readPages(revision, from, to) {
  return Page.find({ revision, page: { $gte: from, $lte: to } }, "page text -_id")
    .sort({ page: 1 }).lean();
}

export function searchChunks(queryVector, revision, limit = 3) {
  return Chunk.aggregate([
    { $vectorSearch: { index: INDEX_NAME, path: "embedding", queryVector, numCandidates: 100, limit } },
    // Post-filter because the existing Atlas index has no filter fields.
    { $match: { revision } },
    { $project: { _id: 0, source: 1, page: 1, content: 1, score: { $meta: "vectorSearchScore" } } },
  ]);
}

export async function history(_id, revision) {
  return (await Session.findOne({ _id, revision }).lean())?.messages ?? [];
}

export function remember(_id, revision, message, answer) {
  return Session.updateOne({ _id }, {
    $set: { revision },
    $push: { messages: { $each: [{ role: "user", text: message }, { role: "model", text: answer }], $slice: -10 } },
  }, { upsert: true });
}

export const clearHistory = (_id) => Session.deleteOne({ _id });
