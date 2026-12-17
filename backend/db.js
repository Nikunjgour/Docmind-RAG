import mongoose from "mongoose";

const chunkSchema = new mongoose.Schema({
  source: String,
  content: String,
  embedding: [Number],
});
const Chunk = mongoose.model("Chunk", chunkSchema);
const INDEX_NAME = "chunks_vector_index";

export async function connectDB() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log("MongoDB connected");
  await Chunk.createCollection();
  await createVectorIndex();
}

async function createVectorIndex() {
  const collection = mongoose.connection.db.collection("chunks");
  const existing = await collection.listSearchIndexes(INDEX_NAME).toArray();
  if (existing.length === 0) {
    await collection.createSearchIndex({
      name: INDEX_NAME,
      type: "vectorSearch",
      definition: {
        fields: [{ type: "vector", path: "embedding", numDimensions: 768, similarity: "cosine" }],
      },
    });
    console.log("Vector index ban rahi hai...");
  }
  // index tayyar (queryable) hone tak ruko
  for (let i = 0; i < 30; i++) {
    const list = await collection.listSearchIndexes(INDEX_NAME).toArray();
    if (list[0] && list[0].queryable) {
      console.log("Vector index ready");
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  console.log("Index abhi tak ready nahi hui, thodi der baad try karo");
}

export async function saveChunk(source, content, embedding) {
  await Chunk.create({ source, content, embedding });
}

export async function searchChunks(questionEmbedding, k = 3) {
  const results = await Chunk.aggregate([
    {
      $vectorSearch: {
        index: INDEX_NAME,
        path: "embedding",
        queryVector: questionEmbedding,
        numCandidates: 100,
        limit: k,
      },
    },
    { $project: { _id: 0, source: 1, content: 1, score: { $meta: "vectorSearchScore" } } },
  ]);
  return results.map((r) => ({ ...r, score: Number(r.score.toFixed(3)) }));
}

export async function deleteAll() {
  await Chunk.deleteMany({});
}
