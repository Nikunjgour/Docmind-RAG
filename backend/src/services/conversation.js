// Message validate karo aur streamed answer ko current chat mein save karo.
import { RequestError } from "../utils/RequestError.js";
import { publicChat } from "../utils/publicChat.js";

// Request ka message validate karke saaf text do.
function question(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 4000)
    throw new RequestError("Enter a message of 1 to 4000 characters.");
  return value.trim();
}

// HTTP stream se pehle message aur recent history taiyaar karo.
export async function prepare(db, chat, input) {
  const message = question(input);
  const history = await db.history(chat.chatId, true);
  return { message, history, chat };
}

// Sirf loaded document ke revision ko search aur read karne do.
function documentTools({ db, ai }, { chatId, document }, signal) {
  if (!document) return document;
  return {
    file: document.name,
    pageCount: document.pages,
    // Gemini query ko vector bana kar isi file mein dhoondo.
    async search(query) {
      const vector = await ai.getEmbedding(query, "RETRIEVAL_QUERY", signal);
      signal.throwIfAborted();
      return db.searchChunks(vector, chatId, document.revision);
    },
    // Number range se isi revision ke pages laao.
    read(from, to) {
      return db.readPages(chatId, document.revision, from, to);
    },
  };
}

// Stream se tool aur text events bhejo. Save hone par hi done bhejo.
export async function answer(services, { chat, message, history }, { signal, emit }) {
  const { ai, db } = services;
  const tools = documentTools(services, chat, signal);
  const result = await ai.streamChat(history, message, tools, { signal, emit });

  // Stop ya disconnect par adhura jawab mat likho.
  signal.throwIfAborted();
  emit("sources", { sources: result.sources });
  let title = chat.title;
  if (!chat.document && !history.length) title = Array.from(message).slice(0, 30).join("");
  const updated = await db.remember(chat, title, message, result);
  emit("done", { chat: publicChat(updated), mode: result.mode, toolsUsed: result.toolsUsed });
}
