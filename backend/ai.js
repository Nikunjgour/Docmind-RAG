import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const GEN_MODEL = process.env.GEN_MODEL || "gemini-3.8-flash";

export async function getEmbedding(text, taskType = "RETRIEVAL_DOCUMENT") {
  const result = await ai.models.embedContent({
    model: "gemini-embedding-001",
    contents: text,
    config: { taskType, outputDimensionality: 768 },
  });
  return result.embeddings[0].values;
}

export async function askGemini(prompt) {
  const response = await ai.models.generateContent({ model: GEN_MODEL, contents: prompt });
  return response.text;
}
