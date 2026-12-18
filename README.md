# DocMind RAG

Without a file, Gemini answers general questions. With a file, it searches the current PDF or TXT and answers from that document. The responsive React chat includes Markdown, tool activity, expandable sources, example questions, and light and dark themes.

## Run locally

Use Node.js 22.13+ or 24 and the existing Atlas database. Keep the existing **chunks_vector_index** on **chunks.embedding** (768 dimensions, cosine). Startup checks that it is queryable. No database or search index creation is needed.

In the ignored backend/.env, keep MONGODB_URI (including the existing database name), GEMINI_API_KEY, GEN_MODEL (a Gemini model with function calling), EMBED_MODEL (the existing embedding model supporting 768 dimensions and retrieval tasks) and PORT (default 4000). Never commit credentials.

From the `rag-js` folder, install dependencies once on a fresh checkout.

```sh
npm install
npm --prefix backend install
npm --prefix frontend install
```

Start both servers in one terminal from `rag-js`.

```sh
npm run dev
```

Open http://localhost:5173. Look for `[api]` and `[ui]` in the logs. Press Ctrl+C to stop both servers. The UI connects to http://localhost:4000 by default. Set VITE_API_URL in frontend/.env without a trailing slash for another backend origin, then restart Vite.

Run `npm --prefix backend test` and `npm --prefix frontend run build` from the same folder.

## API

| Method | Path | Input | Response |
|---|---|---|---|
| GET | /health or / | — | {status: "ok"} (process check) |
| POST | /upload | Multipart field file, PDF or UTF-8 TXT up to 10 MB | {file, pageCount, chunksSaved, skipped} |
| GET | /document | — | {file, pageCount, chunksSaved} or null |
| DELETE | /document or /reset | — | {mode: "general"} |
| POST | /chat or /ask | JSON {sessionId, message} | {answer, sources, toolsUsed, mode} |
| GET | /search | question, optional k (1–10, default 3) | Array of {source, page, content, score} |
| DELETE | /chat/:sessionId | — | {cleared: true} |

Use a stable session ID of 1–128 letters, digits, hyphens or underscores. Messages can contain up to 4,000 characters. Legacy /ask also accepts {question} without memory. Errors return {error}. The API allows 60 requests per IP per minute. A concurrent chat or change can return 409. Retry after the active operation finishes.

## How it works

- One file is shared across sessions. Upload again after upgrading to populate page metadata. The first successful upload replaces all legacy chunks. Removing the document also clears all chunks. Use only the intended project database.
- Matching SHA-256 hashes skip indexing. Otherwise the server extracts numbered pages (TXT is one page), splits around paragraphs and sentences with a 500-character target and about 100 characters of overlap, then embeds each chunk. A transaction deletes the previous data before inserting the replacement. File changes clear chat histories. Scans without text need OCR.
- Each session keeps ten recent messages. In document mode Gemini writes a search query from the conversation. The server requires a top-three score of at least 0.75 before allowing a grounded answer. It can provide the first page and metadata or read up to ten pages per call. The loop allows five model turns. Sources are vector matches. Page reads have no independent similarity score.
- If evidence is missing, the intended reply is “I couldn't find that in your document. Remove the PDF to chat about anything else.” Check /search for low scores. Broad summaries may miss the threshold. Atlas indexing can lag briefly after upload.
- This is a local, unauthenticated project. File text and messages are sent to Gemini. Use non-sensitive samples. Large documents can take time and consume embedding quota.

## Using the chat

Choose a starter question or type a message. Enter sends it and Shift+Enter inserts a line break. The theme follows your system until you choose a theme with the header button.

Drop a PDF or TXT onto the sidebar or use the paperclip. On phones, open the menu to manage the file. Wait for indexing after upload. Confirm before replacing a document. Expand **Sources** to inspect page numbers, similarity scores and passages.

**New chat** clears the current session and keeps the file. Removing the document returns to general chat. The browser stores your session ID and theme. Refreshing the page clears the visible transcript, but the server still uses recent messages for follow-ups. Use New chat to start fresh.

## Live checks

Run npm test in backend for offline tests with simulated services. For live checks, use an API client with the same sessionId on each turn. Try a general follow-up, upload docs/sample.txt twice, ask about refunds, then ask an unrelated question. Replace it with a multi-page PDF and verify sources and toolsUsed. Clear the session, then remove the file and verify general chat returns.
