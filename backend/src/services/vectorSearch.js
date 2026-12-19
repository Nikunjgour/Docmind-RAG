// Isi collection ka ek vector index taiyaar karo aur document ke matching chunks laao.
import { setTimeout as sleep } from "node:timers/promises";
import Chunk from "../models/Chunk.js";

// Purana Atlas search index aur uski definition hi use karo.
export const INDEX_NAME = "chunks_vector_index";
const fields = [
  { type: "vector", path: "embedding", numDimensions: 768, similarity: "cosine" },
  { type: "filter", path: "chatId" },
];

// Atlas ke fields ko expected definition se mila kar true ya false do.
function matches(index) {
  const actual = index.latestDefinition?.fields ?? index.definition?.fields;
  if (actual?.length !== fields.length) return false;
  for (const required of fields) {
    const field = actual.find((candidate) => candidate.path === required.path);
    if (!field) return false;
    for (const [key, value] of Object.entries(required)) {
      if (field[key] !== value) return false;
    }
  }
  return true;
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

// Query vector se isi chat ke sabse kareeb teen chunks do.
export function searchChunks(queryVector, chatId, revision) {
  return Chunk.aggregate([
    {
      $vectorSearch: {
        index: INDEX_NAME,
        path: "embedding",
        queryVector,
        filter: { chatId: { $eq: chatId } },
        numCandidates: 100,
        limit: 3,
      },
    },
    { $match: { chatId, revision } },
    { $project: { _id: 0, source: 1, page: 1, content: 1, score: { $meta: "vectorSearchScore" } } },
  ]);
}
