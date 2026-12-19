// API aur evaluation dono ke liye PDF aur TXT parse, index aur replace karo.
import { createHash, randomUUID } from "node:crypto";
import { PDFParse } from "pdf-parse";
import * as database from "./chatStore.js";
import * as gemini from "./embeddings.js";
import { makeChunks } from "./chunker.js";
import { publicChat } from "../utils/publicChat.js";
import { RequestError } from "../utils/RequestError.js";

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
    return (await parser.getText()).pages.map((page) => page.text);
  } catch {
    throw new RequestError("Cannot read this PDF. Check for damage or password protection.");
  } finally {
    await parser.destroy();
  }
}

// Naye pages ke vectors pehle banao, phir file badlo.
async function embedPages(pages, source, ai, cancelled) {
  const chunks = [];
  for (const { chatId, revision, page, text } of pages) {
    for (const content of makeChunks(text)) {
      // Tab band ho gaya toh baaki chunks ke liye quota mat kharch karo.
      if (cancelled()) return;
      const embedding = await ai.getEmbedding(content);
      chunks.push({ chatId, revision, source, page, content, embedding });
    }
  }
  return chunks;
}

// Upload aur evaluation dono mein same PDF parser, chunking aur embeddings use karo.
export async function indexFile(file, chat, db = database, ai = gemini, cancelled = () => false) {
  if (file?.size > 10 * 1024 * 1024) throw new RequestError("File exceeds 10 MB.", 413);
  // File type aur hash dono match hon toh re-embedding skip karo.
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
  const chunks = await embedPages(pages, file.originalname, ai, cancelled);
  if (!chunks) return;
  if (!chunks.length) {
    if (pdf) throw new RequestError("No readable text found. Try a PDF with selectable text.");
    throw new RequestError("This text file is blank. Choose a file with readable text.");
  }
  const document = { name: file.originalname, pages: pages.length, hash, revision };
  if (cancelled()) return;
  const updated = await db.replaceDocument(chat, document, pages, chunks);
  return { chat: publicChat(updated), skipped: false };
}

// File ho toh uska data hatao aur general chat ka metadata do.
export async function remove(db, chat) {
  if (!chat.document) return publicChat(chat);
  return publicChat(await db.replaceDocument(chat, null));
}
