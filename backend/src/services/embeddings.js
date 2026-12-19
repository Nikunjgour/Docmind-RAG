// Gemini client aur 768-value embedding ki request sambhalo.
import { GoogleGenAI } from "@google/genai";

let client;
// Pehli request par Gemini client banao aur uske models do.
export function models() {
  client ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return client.models;
}

// Text aur task se 768 values ka vector lo. Stop par request cancel karo.
export async function getEmbedding(text, taskType = "RETRIEVAL_DOCUMENT", signal) {
  const result = await models().embedContent({
    model: process.env.EMBED_MODEL,
    contents: text,
    config: { abortSignal: signal, taskType, outputDimensionality: 768 },
  });
  const vector = result.embeddings?.[0]?.values;
  if (vector?.length !== 768) throw new Error("Invalid embedding");
  return vector;
}
