# DocMind RAG

Phase A adds a two-mode chat API. Without a file, Gemini answers general questions. With a file, it searches the current PDF or TXT and answers from that document. The existing frontend still uses the single-question form. The chat redesign is Phase B.

## Run locally

Use Node.js 22.13+ or 24 and the existing Atlas database. Keep the existing **chunks_vector_index** on **chunks.embedding** (768 dimensions, cosine). Startup checks that it is queryable. No database or search index creation is needed.

In the ignored backend/.env, keep MONGODB_URI (including the existing database name), GEMINI_API_KEY, GEN_MODEL (a Gemini model with function calling), EMBED_MODEL (the existing embedding model supporting 768 dimensions and retrieval tasks) and PORT (default 4000). Never commit credentials.

In one terminal run the backend.

```sh
cd backend
npm install
npm test
npm run dev
```

In another terminal run the frontend.

```sh
cd frontend
npm install
npm run build
npm run dev
```

Open http://localhost:5173. The current form expects http://localhost:4000. The backend runs directly in Node and needs no compilation. Use `node --check server.js` in backend for a syntax check.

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

## Phase A checks

Run npm test in backend for offline tests with simulated services. For live checks, use an API client with the same sessionId on each turn. Try a general follow-up, upload docs/sample.txt twice, ask about refunds, then ask an unrelated question. Replace it with a multi-page PDF and verify sources and toolsUsed. Clear the session, then remove the file and verify general chat returns.
