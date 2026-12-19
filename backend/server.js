import "dotenv/config";
import dns from "node:dns";
import { createHash, randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import express from "express";
import cors from "cors";
import { createAdmin } from "./admin.js";
import helmet from "helmet";
import { createAuth } from "./auth.js";
import multer from "multer";
import { PDFParse } from "pdf-parse";
import * as database from "./db.js";
import { makeChunks } from "./chunker.js";
import * as gemini from "./ai.js";

// Atlas ke DNS lookup ke liye purana workaround rakho.
dns.setServers(["8.8.8.8", "1.1.1.1"]);

class RequestError extends Error {
  // Message aur status ko client error mein rakho.
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// Request ka message validate karke saaf text do.
function question(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 4000)
    throw new RequestError("Enter a message of 1 to 4000 characters.");
  return value.trim();
}

// Chat record se UI ki summary banao, owner aur hash hatao.
function publicChat({ chatId, title, createdAt, updatedAt, document }) {
  return { chatId, title, createdAt, updatedAt, document: document && {
    name: document.name, pages: document.pages, revision: document.revision,
  } };
}

// Upload ko padh kar har page ka text alag do.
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
  // PDF parser ka kaam khatam hote hi memory chhodo.
  const parser = new PDFParse({ data: file.buffer });
  try {
    return (await parser.getText()).pages.map(page => page.text);
  } catch {
    throw new RequestError("Cannot read this PDF. Check for damage or password protection.");
  } finally {
    await parser.destroy();
  }
}

// IP aur limit se ek minute ka request counter banao.
function rateLimit(limit) {
  const counts = new Map();
  setInterval(() => counts.clear(), 60000).unref();
  // Limit cross hui toh 429 do.
  return (req, res, next) => {
    const count = (counts.get(req.ip) ?? 0) + 1;
    counts.set(req.ip, count);
    if (count > limit) throw new RequestError("Too many requests. Try again in a minute.", 429);
    next();
  };
}

// Upload aur evaluation dono mein same PDF parser, chunking aur embeddings use karo.
export async function indexFile(file, chat, db = database, ai = gemini, cancelled = () => false) {
  if (file?.size > 10 * 1024 * 1024) throw new RequestError("File exceeds 10 MB.", 413);
  const previous = chat.document;
  const { chatId } = chat;
  if (!file?.size || !/\.(pdf|txt)$/i.test(file.originalname))
    throw new RequestError("Choose a non-empty PDF or TXT file up to 10 MB.");
  const pdf = /\.pdf$/i.test(file.originalname);
  const hash = createHash("sha256").update(file.buffer).digest("hex");
  if (previous?.hash === hash && /\.pdf$/i.test(previous.name) === pdf)
    return { chat: publicChat(chat), skipped: true };

  // Naye pages ke vectors pehle banao, phir file badlo.
  const revision = randomUUID();
  const texts = await extract(file, pdf);
  const pages = texts.map((text, i) => ({ chatId, page: i + 1, text, revision }));
  const chunks = [];
  for (const { page, text } of pages) {
    for (const content of makeChunks(text)) {
      // Tab band ho gaya toh baaki chunks ke liye quota mat kharch karo.
      if (cancelled()) return;
      const embedding = await ai.getEmbedding(content);
      chunks.push({ chatId, revision, source: file.originalname, page, content, embedding });
    }
  }
  if (!chunks.length) throw new RequestError(pdf
    ? "No readable text found. Try a PDF with selectable text."
    : "This text file is blank. Choose a file with readable text.");
  const document = { name: file.originalname, pages: pages.length, hash, revision };
  if (cancelled()) return;
  const updated = await db.replaceDocument(chat, document, pages, chunks);
  return { chat: publicChat(updated), skipped: false };
}

// DB, AI aur JWT secret se Express app taiyaar karo.
export function createApp(db = database, ai = gemini, secret = process.env.JWT_SECRET, env = process.env) {
  const app = express();
  // Render ke ek proxy hop ke peeche asli request IP se rate limit lagao.
  app.set("trust proxy", 1);
  app.use(helmet());
  const auth = createAuth(db, secret);
  const origins = new Set(process.env.FRONTEND_URL?.split(",").map(value => value.trim()).filter(Boolean));
  app.use(cors({
    // Browser origin ko env ki allowed list se milaao.
    origin(origin, done) {
      if (!origin || origins.has(origin))
        return done(null, true);
      done(new RequestError("Origin not allowed.", 403));
    },
  }), rateLimit(60), express.json({ limit: "32kb" }));
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 0 } });

  // Bina login ke server status do.
  app.get("/health", (req, res) => res.json({ status: "ok" }));
  // Login aur chat ke private responses browser cache mein mat rakho.
  app.use(["/auth", "/chats", "/admin"], (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  // Har IP ko ek minute mein das auth requests do. Upload padhne se pehle bhi login check karo.
  // Admin ke liye alag login aur role check rakho.
  app.use("/admin", createAdmin(db, secret, env));
  app.use("/auth", rateLimit(10), auth.router);
  app.use("/chats", auth.requireUser);

  // Ek account ki tabs se aayi list updates ko order mein chalao.
  const lists = new Map();
  const manage = handler => async (req, res) => {
    const id = req.userId;
    const previous = lists.get(id) ?? Promise.resolve();
    const pending = previous.catch(() => {}).then(() => handler(req, res));
    lists.set(id, pending);
    try { await pending; }
    finally { if (lists.get(id) === pending) lists.delete(id); }
  };
  // User ki list khaali ho toh pehli chat banao.
  async function list(userId) {
    const chats = await db.listChats(userId);
    if (!chats.length) chats.push(await db.createChat(userId, chats));
    return chats.map(publicChat);
  }

  // Login wale account ki chat summaries do.
  app.get("/chats", manage(async (req, res) => res.json(await list(req.userId))));
  // Do chats ke baad nayi chat banane se roko.
  app.post("/chats", manage(async (req, res) => {
    const chats = await db.listChats(req.userId);
    if (chats.length >= 2) throw new RequestError("Max 2 chats. Delete one to start a new one.", 409);
    const chat = await db.createChat(req.userId, chats);
    res.status(201).json(publicChat(chat));
  }));

  // Lambi upload sirf usi chat ko busy rakhegi, doosri chat chalegi.
  const busy = new Set();
  // Owner aur file revision verify karke hi route chalao.
  const scoped = handler => async (req, res) => {
    const { chatId } = req.params;
    const key = req.userId + ":" + chatId;
    if (busy.has(key)) throw new RequestError("This chat is busy. Try again shortly.", 409);
    busy.add(key);
    try {
      const chat = await db.findChat(req.userId, chatId);
      if (!chat) throw new RequestError("Chat not found. Refresh your chat list.", 404);
      const expected = req.get("X-Document-Revision");
      if (expected !== undefined && expected !== (chat.document?.revision ?? "general"))
        throw new RequestError("The document changed in another tab. Check the current file and try again.", 412);
      await handler(req, res, chat);
    } finally {
      busy.delete(key);
    }
  };

  // Sirf chuni hui chat hatao aur bachi hui list do.
  app.delete("/chats/:chatId", manage(scoped(async (req, res, chat) => {
    await db.deleteChat(chat);
    res.json(await list(req.userId));
  })));

  // Chat ke messages aur metadata UI ko do.
  app.get("/chats/:chatId/messages", scoped(async (req, res, chat) => {
    res.json({ chat: publicChat(chat), messages: await db.history(chat.chatId) });
  }));

  // File validate karo aur wahi content dobara aaye toh skip karo.
  app.post("/chats/:chatId/upload", upload.single("file"), scoped(async (req, res, chat) => {
    const result = await indexFile(req.file, chat, db, ai, () => res.destroyed);
    if (result) res.json(result);
  }));

  // File hata kar isi chat ko general mode mein laao.
  app.delete("/chats/:chatId/document", scoped(async (req, res, chat) => {
    const updated = chat.document ? await db.replaceDocument(chat, null) : chat;
    res.json(publicChat(updated));
  }));

  // History aur active file se jawab lo aur dono messages save karo.
  app.post("/chats/:chatId/chat", scoped(async (req, res, chat) => {
    const message = question(req.body?.message);
    const { chatId, document } = chat;
    const history = await db.history(chatId, true);
    // Auth aur validation ke baad hi SSE shuru karo, taaki pehle ke errors JSON mein milen.
    const controller = new AbortController();
    const { signal } = controller;
    res.once("close", () => controller.abort());
    res.set({
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();

    // Har event ka JSON ek hi line par rakho, Markdown ki newlines bhi safe rahengi.
    function emit(event, data) {
      if (!res.destroyed && !res.writableEnded)
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
    // Lambi tool request ke dauran proxy connection khula rakho.
    const heartbeat = setInterval(() => {
      if (!res.destroyed) res.write(": waiting\n\n");
    }, 15000);

    try {
      const result = await ai.streamChat(history, message, document && {
        file: document.name, pageCount: document.pages,
        search: async query => {
          const vector = await ai.getEmbedding(query, "RETRIEVAL_QUERY", signal);
          signal.throwIfAborted();
          return db.searchChunks(vector, chatId, document.revision);
        },
        read: (from, to) => db.readPages(chatId, document.revision, from, to),
      }, { signal, emit });

      // Stop ya disconnect par adhura jawab mat likho. Save ke baad hi done bhejo.
      signal.throwIfAborted();
      emit("sources", { sources: result.sources });
      const title = document || history.length ? chat.title : Array.from(message).slice(0, 30).join("");
      const updated = await db.remember(chat, title, message, result);
      emit("done", { chat: publicChat(updated), mode: result.mode, toolsUsed: result.toolsUsed });
    } catch (err) {
      if (!signal.aborted) emit("error", { error: err.status === 429
        ? "AI quota reached. Try again later."
        : "The reply was interrupted. Please try again." });
    } finally {
      clearInterval(heartbeat);
      if (!res.destroyed) res.end();
    }
  }));

  app.use((req, res) => res.status(404).json({ error: "Route not found." }));
  // Client ko saaf error do, logs mein request ya credentials mat likho.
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

// Server start karne se pehle env aur DB check karo.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const key of ["MONGODB_URI", "GEMINI_API_KEY", "GEN_MODEL", "EMBED_MODEL", "JWT_SECRET", "FRONTEND_URL", "GEOCODING_URL", "FORECAST_URL", "PORT"]) {
    if (!process.env[key]?.trim()) throw new Error(`Set ${key} in backend/.env`);
  }
  const app = createApp();
  await database.connectDB();
  const port = Number(process.env.PORT);
  const server = app.listen(port, () => console.log(`DocMind API listening on port ${port}`));

  // Deploy ya Ctrl+C par naye requests roko. Active streams ko khatam hone ka samay do.
  let stopping = false;
  // Signal milne par ek baar HTTP aur Mongo connections band karo.
  async function shutdown() {
    if (stopping) return;
    stopping = true;
    const deadline = setTimeout(() => server.closeAllConnections(), 24000);
    deadline.unref();
    await new Promise(resolve => server.close(resolve));
    clearTimeout(deadline);
    await database.disconnectDB();
  }
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}
