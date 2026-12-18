import "dotenv/config";
import dns from "node:dns";
import { createHash, randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import express from "express";
import cors from "cors";
import multer from "multer";
import { PDFParse } from "pdf-parse";
import * as database from "./db.js";
import { makeChunks } from "./chunker.js";
import * as gemini from "./ai.js";

dns.setServers(["8.8.8.8", "1.1.1.1"]);

class RequestError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function question(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 4000)
    throw new RequestError("Enter a message of 1 to 4000 characters.");
  return value.trim();
}

function sessionId(value) {
  if (typeof value !== "string" || !/^[\w-]{1,128}$/.test(value))
    throw new RequestError("Provide a valid sessionId using letters, digits, underscores or hyphens.");
  return value;
}

async function extract(file, pdf) {
  if (!pdf) {
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(file.buffer);
      if (text.includes("\0") || text.startsWith("%PDF-")) throw new Error();
      return [text];
    } catch {
      throw new RequestError("Choose a UTF-8 plain text file.");
    }
  }
  if (!file.buffer.subarray(0, 5).equals(Buffer.from("%PDF-")))
    throw new RequestError("This file is not a PDF.");
  const parser = new PDFParse({ data: file.buffer });
  try {
    return (await parser.getText()).pages.map(page => page.text);
  } catch {
    throw new RequestError("Cannot read this PDF. Check for damage or password protection.");
  } finally {
    await parser.destroy();
  }
}

function publicInfo(doc) {
  if (!doc) return null;
  const { file, pageCount, chunksSaved } = doc;
  return { file, pageCount, chunksSaved };
}

function rateLimit() {
  const counts = new Map();
  setInterval(() => counts.clear(), 60000).unref();
  return (req, res, next) => {
    const count = (counts.get(req.ip) ?? 0) + 1;
    counts.set(req.ip, count);
    if (count > 60) throw new RequestError("Too many requests. Try again in a minute.", 429);
    next();
  };
}

export function createApp(db = database, ai = gemini) {
  const app = express();
  app.use(cors(), rateLimit(), express.json({ limit: "32kb" }));
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 0 } });

  // One shared document in one server process. Keep chat turns and replacements consistent.
  let busy = false;
  const exclusive = handler => async (req, res) => {
    if (busy) throw new RequestError("Another request is running. Try again shortly.", 409);
    busy = true;
    try {
      await handler(req, res);
    } finally {
      busy = false;
    }
  };

  app.get(["/", "/health"], (req, res) => res.json({ status: "ok" }));
  app.get("/document", async (req, res) => res.json(publicInfo(await db.current())));

  app.post("/upload", upload.single("file"), exclusive(async (req, res) => {
    const file = req.file;
    if (!file?.size || !/\.(pdf|txt)$/i.test(file.originalname))
      throw new RequestError("Choose a non-empty PDF or TXT file up to 10 MB.");
    const pdf = /\.pdf$/i.test(file.originalname);
    const hash = createHash("sha256").update(file.buffer).digest("hex");
    const previous = await db.current();
    if (previous?.hash === hash && /\.pdf$/i.test(previous.file) === pdf)
      return res.json({ ...publicInfo(previous), skipped: true });

    const revision = randomUUID();
    const texts = await extract(file, pdf);
    const pages = texts.map((text, i) => ({ page: i + 1, text, revision }));
    const chunks = [];
    for (const { page, text } of pages) {
      for (const content of makeChunks(text)) {
        const embedding = await ai.getEmbedding(content);
        chunks.push({ revision, source: file.originalname, page, content, embedding });
      }
    }
    if (!chunks.length) throw new RequestError("No readable text found. Scanned PDFs require OCR.");
    const info = { file: file.originalname, pageCount: pages.length, chunksSaved: chunks.length, hash, revision };
    await db.replaceDocument(info, pages, chunks);
    res.json({ ...publicInfo(info), skipped: false });
  }));

  app.delete(["/document", "/reset"], exclusive(async (req, res) => {
    await db.replaceDocument();
    res.json({ mode: "general" });
  }));

  async function search(doc, query, k = 3) {
    const vector = await ai.getEmbedding(query, "RETRIEVAL_QUERY");
    return db.searchChunks(vector, doc.revision, k);
  }

  app.get("/search", async (req, res) => {
    const query = question(req.query.question);
    const k = Number(req.query.k ?? 3);
    if (!Number.isInteger(k) || k < 1 || k > 10) throw new RequestError("Choose k from 1 to 10.");
    const doc = await db.current();
    res.json(doc ? await search(doc, query, k) : []);
  });

  app.post(["/chat", "/ask"], exclusive(async (req, res) => {
    const legacy = req.path === "/ask";
    const message = question(req.body?.message ?? (legacy ? req.body?.question : undefined));
    const id = legacy && req.body.sessionId === undefined ? null : sessionId(req.body.sessionId);
    const doc = await db.current();
    const revision = doc?.revision ?? "general";
    const history = id ? await db.history(id, revision) : [];
    const result = await ai.chat(history, message, doc && {
      ...publicInfo(doc),
      search: query => search(doc, query),
      read: (from, to) => db.readPages(revision, from, to),
    });
    if (id) await db.remember(id, revision, message, result.answer);
    res.json(result);
  }));

  app.delete("/chat/:sessionId", exclusive(async (req, res) => {
    await db.clearHistory(sessionId(req.params.sessionId));
    res.json({ cleared: true });
  }));

  app.use((req, res) => res.status(404).json({ error: "Route not found." }));
  app.use((err, req, res, next) => {
    if (err instanceof RequestError) return res.status(err.status).json({ error: err.message });
    if (err.code === "LIMIT_FILE_SIZE" || err.type === "entity.too.large")
      return res.status(413).json({ error: "Request too large. Files must be 10 MB or smaller." });
    if (err instanceof multer.MulterError || err.type === "entity.parse.failed" || err.message?.startsWith("Multipart:"))
      return res.status(400).json({ error: "Check the JSON body or upload one file in the file field." });
    if (err.status === 429) return res.status(429).json({ error: "AI quota reached. Try again later." });
    console.error("Request failed", err.name, err.status);
    res.status(503).json({ error: "Cannot complete the request. Check the database and AI service." });
  });
  return app;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const key of ["MONGODB_URI", "GEMINI_API_KEY", "GEN_MODEL", "EMBED_MODEL"]) {
    if (!process.env[key]?.trim()) throw new Error(`Set ${key} in backend/.env`);
  }
  await database.connectDB();
  const port = process.env.PORT || 4000;
  createApp().listen(port, () => console.log(`DocMind API at http://localhost:${port}`));
}
