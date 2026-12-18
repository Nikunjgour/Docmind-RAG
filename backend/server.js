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

function publicChat({ chatId, title, createdAt, updatedAt, document }) {
  return { chatId, title, createdAt, updatedAt, document: document && {
    name: document.name, pages: document.pages, revision: document.revision,
  } };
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
  app.use(cors({
    origin(origin, done) {
      if (!origin || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin))
        return done(null, true);
      done(new RequestError("Open DocMind from a local browser address.", 403));
    },
  }), rateLimit(), express.json({ limit: "32kb" }));
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 0 } });

  app.get("/health", (req, res) => res.json({ status: "ok" }));
  app.use("/chats", (req, res, next) => {
    const id = req.get("X-Client-Id");
    if (!id || !/^[a-zA-Z0-9_-]{1,128}$/.test(id))
      throw new RequestError("Provide a valid X-Client-Id header.");
    req.clientId = id;
    res.set("Cache-Control", "no-store");
    next();
  });

  // Serialize list changes per browser, including first use from multiple tabs.
  const lists = new Map();
  const manage = handler => async (req, res) => {
    const id = req.clientId;
    const previous = lists.get(id) ?? Promise.resolve();
    const pending = previous.catch(() => {}).then(() => handler(req, res));
    lists.set(id, pending);
    try { await pending; }
    finally { if (lists.get(id) === pending) lists.delete(id); }
  };
  async function list(clientId) {
    const chats = await db.listChats(clientId);
    if (!chats.length) chats.push(await db.createChat(clientId, chats));
    return chats.map(publicChat);
  }

  app.get("/chats", manage(async (req, res) => res.json(await list(req.clientId))));
  app.post("/chats", manage(async (req, res) => {
    const chats = await db.listChats(req.clientId);
    if (chats.length >= 2) throw new RequestError("Max 2 chats. Delete one to start a new one.", 409);
    const chat = await db.createChat(req.clientId, chats);
    res.status(201).json(publicChat(chat));
  }));

  // A long upload in one chat must never lock another chat.
  const busy = new Set();
  const scoped = handler => async (req, res) => {
    const { chatId } = req.params;
    const key = req.clientId + ":" + chatId;
    if (busy.has(key)) throw new RequestError("This chat is busy. Try again shortly.", 409);
    busy.add(key);
    try {
      const chat = await db.findChat(req.clientId, chatId);
      if (!chat) throw new RequestError("Chat not found. Refresh your chat list.", 404);
      const expected = req.get("X-Document-Revision");
      if (expected !== undefined && expected !== (chat.document?.revision ?? "general"))
        throw new RequestError("The document changed in another tab. Check the current file and try again.", 412);
      await handler(req, res, chat);
    } finally {
      busy.delete(key);
    }
  };

  app.delete("/chats/:chatId", manage(scoped(async (req, res, chat) => {
    await db.deleteChat(chat);
    res.json(await list(req.clientId));
  })));

  app.get("/chats/:chatId/messages", scoped(async (req, res, chat) => {
    res.json({ chat: publicChat(chat), messages: await db.history(chat.chatId) });
  }));

  app.post("/chats/:chatId/upload", upload.single("file"), scoped(async (req, res, chat) => {
    const previous = chat.document;
    const { chatId } = chat;
    const file = req.file;
    if (!file?.size || !/\.(pdf|txt)$/i.test(file.originalname))
      throw new RequestError("Choose a non-empty PDF or TXT file up to 10 MB.");
    const pdf = /\.pdf$/i.test(file.originalname);
    const hash = createHash("sha256").update(file.buffer).digest("hex");
    if (previous?.hash === hash && /\.pdf$/i.test(previous.name) === pdf)
      return res.json({ chat: publicChat(chat), skipped: true });

    const revision = randomUUID();
    const texts = await extract(file, pdf);
    const pages = texts.map((text, i) => ({ chatId, page: i + 1, text, revision }));
    const chunks = [];
    for (const { page, text } of pages) {
      for (const content of makeChunks(text)) {
        // A closed tab should not keep spending quota on the remaining chunks.
        if (res.destroyed) return;
        const embedding = await ai.getEmbedding(content);
        chunks.push({ chatId, revision, source: file.originalname, page, content, embedding });
      }
    }
    if (!chunks.length) throw new RequestError(pdf
      ? "No readable text found. Try a PDF with selectable text."
      : "This text file is blank. Choose a file with readable text.");
    const document = { name: file.originalname, pages: pages.length, hash, revision };
    if (res.destroyed) return;
    const updated = await db.replaceDocument(chat, document, pages, chunks);
    res.json({ chat: publicChat(updated), skipped: false });
  }));

  app.delete("/chats/:chatId/document", scoped(async (req, res, chat) => {
    const updated = chat.document ? await db.replaceDocument(chat, null) : chat;
    res.json(publicChat(updated));
  }));

  app.post("/chats/:chatId/chat", scoped(async (req, res, chat) => {
    const message = question(req.body?.message);
    const { chatId, document } = chat;
    const history = await db.history(chatId, true);
    const result = await ai.chat(history, message, document && {
      file: document.name, pageCount: document.pages,
      search: async query => db.searchChunks(await ai.getEmbedding(query, "RETRIEVAL_QUERY"), chatId, document.revision),
      read: (from, to) => db.readPages(chatId, document.revision, from, to),
    });
    const title = document || history.length ? chat.title : Array.from(message).slice(0, 30).join("");
    const updated = await db.remember(chat, title, message, result);
    res.json({ ...result, chat: publicChat(updated) });
  }));

  app.use((req, res) => res.status(404).json({ error: "Route not found." }));
  app.use((err, req, res, next) => {
    if (err instanceof RequestError) return res.status(err.status).json({ error: err.message });
    if (err.code === "LIMIT_FILE_SIZE" || err.type === "entity.too.large")
      return res.status(413).json({ error: "Request too large. Files must be 10 MB or smaller." });
    if (err.type === "entity.parse.failed")
      return res.status(400).json({ error: "Send a valid JSON body." });
    if (err instanceof multer.MulterError || err.message?.startsWith("Multipart:") || err.message === "Unexpected end of form")
      return res.status(400).json({ error: "Upload one complete document in the file field." });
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
