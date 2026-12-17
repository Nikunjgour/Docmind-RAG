import "dotenv/config";
import dns from "node:dns";
dns.setServers(["8.8.8.8", "1.1.1.1"]);
import express from "express";
import cors from "cors";
import multer from "multer";
import { PDFParse } from "pdf-parse";
import { connectDB, saveChunk, searchChunks, deleteAll } from "./db.js";
import { makeChunks } from "./chunker.js";
const { getEmbedding, askGemini } = await import("./ai.js"); // .env ke baad load

const MIN_SCORE = 0.75; // isse kam score = relevant nahi (apne data se tune karo)

const app = express();
app.use(cors());
app.use(express.json());
const upload = multer({ storage: multer.memoryStorage() });

app.get("/", (req, res) => {
  res.json({ message: "RAG API chal rahi hai" });
});

app.post("/upload", upload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "File nahi mili" });

  // 1. file se text nikalo
  let text;
  if (req.file.originalname.toLowerCase().endsWith(".pdf")) {
    const parser = new PDFParse({ data: req.file.buffer });
    const result = await parser.getText();
    text = result.text;
    await parser.destroy();
  } else {
    text = req.file.buffer.toString("utf-8");
  }

  // 2. chunks banao, 3. embedding nikalo, 4. DB me save karo
  const chunks = makeChunks(text);
  for (const chunk of chunks) {
    const embedding = await getEmbedding(chunk);
    await saveChunk(req.file.originalname, chunk, embedding);
  }
  res.json({ file: req.file.originalname, chunksSaved: chunks.length });
});

app.get("/search", async (req, res) => {
  const question = req.query.question;
  if (!question) return res.status(400).json({ error: "question bhejo" });
  const k = Number(req.query.k) || 3;
  const questionEmbedding = await getEmbedding(question, "RETRIEVAL_QUERY");
  res.json(await searchChunks(questionEmbedding, k));
});

app.post("/ask", async (req, res) => {
  const question = req.body?.question;
  if (!question) return res.status(400).json({ error: "question bhejo" });
  const questionEmbedding = await getEmbedding(question, "RETRIEVAL_QUERY");
  const results = await searchChunks(questionEmbedding, 3);

  // kuch relevant nahi mila to AI ko bulao hi mat
  if (results.length === 0 || results[0].score < MIN_SCORE) {
    return res.json({
      answer: "Mujhe document me iska jawab nahi mila.",
      sources: [],
    });
  }

  let context = "";
  for (const r of results) context += r.content + "\n---\n";

  const prompt = `Neeche diye gaye CONTEXT ke basis par hi sawal ka jawab do.
Agar jawab context me nahi hai to bolo: "Mujhe document me iska jawab nahi mila."

CONTEXT:
${context}
SAWAL: ${question}
`;
  const answer = await askGemini(prompt);
  res.json({ answer, sources: results });
});

app.delete("/reset", async (req, res) => {
  await deleteAll();
  res.json({ message: "Saare chunks delete ho gaye" });
});

// koi bhi error aaye to JSON me bhejo
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: err.message });
});

await connectDB();
const PORT = process.env.PORT || 4000;
app.listen(PORT, () =>
  console.log(`Server chal raha hai: http://localhost:${PORT}`),
);
