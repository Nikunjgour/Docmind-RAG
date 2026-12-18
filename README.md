# DocMind RAG

Without a file, Gemini answers general questions. With a file, it searches the current PDF or TXT and answers from that document. The responsive React chat includes Markdown, tool activity, expandable sources, example questions, and light and dark themes.

## Features

- Switch between general chat and questions about one shared PDF or TXT file.
- Ask for current weather or temperature in general chat. The **Weather · Open-Meteo** chip shows when Gemini used the weather tool.
- Drop a document into the sidebar, follow upload progress and confirm replacements. Duplicate uploads skip embedding.
- Ask follow-ups using the last ten messages. Start a new chat without removing the document.
- Inspect tool activity, page numbers, matching passages and vector similarity scores.

## Architecture

```mermaid
flowchart TD
    UI[React + Vite] -->|Upload, chat, reset| API[Express 5]
    API -->|PDF or TXT| Parse[Extract pages and split text]
    Parse -->|Chunks| Embed[Gemini embeddings]
    Embed -->|768-dimensional chunk vectors| Atlas[(MongoDB Atlas)]
    API <-->|Current file, pages and session history| Atlas
    API -->|No document| General[General chat]
    General <-->|Up to 3 turns| Model[Gemini generation]
    General <-->|get_weather only for weather questions| Weather[Open-Meteo geocoding and forecast]
    API -->|Document loaded| Agent[Tool loop, up to 5 turns]
    Agent <-->|Tool calls and results| Model
    Agent <-->|Search query and query vector| Embed
    Agent <-->|Vector search, pages and overview| Atlas
    Agent -->|Answer or fallback| API
    Model -->|General answer| API
    API -->|Answer, mode, tools and sources| UI
```

## Run locally

Use Node.js 22.13+ or 24 and the existing Atlas database. Keep the existing **chunks_vector_index** on **chunks.embedding** (768 dimensions, cosine). Startup checks that it is queryable. No database or search index creation is needed.

### Environment variables

Keep credentials in the ignored `backend/.env`. The frontend only needs an override if the API address changes. Never put secrets in Vite variables.

| Variable | File | Value |
|---|---|---|
| `MONGODB_URI` | backend/.env | Atlas connection string including the existing database name |
| `GEMINI_API_KEY` | backend/.env | Gemini API key |
| `GEN_MODEL` | backend/.env | Generation model supporting function calling |
| `EMBED_MODEL` | backend/.env | Embedding model supporting retrieval tasks and 768 output dimensions |
| `PORT` | backend/.env | Optional, defaults to 4000 |
| `VITE_API_URL` | frontend/.env | Optional, defaults to http://localhost:4000 |

### Install and start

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

Run `npm test` for offline backend tests and `npm run build` for the production frontend build from the same folder.

## API

| Method | Path | Input | Response |
|---|---|---|---|
| GET | /health or / | — | {status: "ok"} (process check) |
| POST | /upload | Multipart field file, PDF or UTF-8 TXT up to 10 MB | {file, pageCount, chunksSaved, revision, skipped} |
| GET | /document | — | {file, pageCount, chunksSaved, revision} or null |
| DELETE | /document or /reset | — | {mode: "general"} |
| POST | /chat or /ask | JSON {sessionId, message} | {answer, sources, toolsUsed, mode} |
| GET | /search | question, optional k (1–10, default 3) | Array of {source, page, content, score} |
| DELETE | /chat/:sessionId | — | {cleared: true} |

Use a stable session ID of 1–128 letters, digits, hyphens or underscores. Messages can contain up to 4,000 characters. Legacy /ask also accepts {question} without memory. Errors return {error}. The API allows 60 requests per IP per minute. A concurrent chat or change can return 409. Retry after the active operation finishes.

The UI sends the current `X-Document-Revision` header on chat, upload and delete requests. It uses `general` when no file is loaded. If another tab has changed the document, the API returns HTTP 412 with the current document metadata. The UI updates the file card and keeps the unsent draft. Check the file before retrying. The header is optional for legacy API clients.

## How it works

### Weather in general chat

With no file loaded, Gemini can call `get_weather(city)` for current weather or temperature. Ordinary messages get a direct reply. The backend uses [Open-Meteo geocoding](https://open-meteo.com/en/docs/geocoding-api) to find the first matching city and the [forecast API](https://open-meteo.com/en/docs) for its local day. Only the city and coordinates are sent to Open-Meteo. No additional API key is needed.

The tool returns city, country, conditions, current and feels-like temperatures, humidity, wind, today's low and high, and peak precipitation probability. The two requests share a five-second timeout. Missing cities and service failures are reported to Gemini. The general chat loop allows up to three model turns. When a PDF or TXT file is loaded, Gemini can only use the document tools.

### Document chat

- One file is shared across sessions. Upload again after upgrading to populate page metadata. The first successful upload replaces all legacy chunks. Removing the document also clears all chunks. Use only the intended project database.
- Matching SHA-256 hashes skip indexing. Otherwise the server extracts numbered pages (TXT is one page), splits around paragraphs and sentences with a 500-character target and about 100 characters of overlap, then embeds each chunk. A transaction deletes the previous data before inserting the replacement. File changes clear chat histories. Scans without text need OCR.
- Each session keeps ten recent messages. In document mode Gemini writes a search query from the conversation. The server requires a top-three score of at least 0.75 before allowing a grounded answer. It can provide the first page and metadata or read up to ten pages per call. The loop allows five model turns. Sources are vector matches. Page reads have no independent similarity score.
- If evidence is missing, the intended reply is “I couldn't find that in your document. Remove the PDF to chat about anything else.” Check /search for low scores. Broad summaries may miss the threshold. Atlas indexing can lag briefly after upload.
- This is a local, unauthenticated project. Use localhost or a loopback address in your browser. Keep the API off public networks. File text and messages are sent to Gemini. Use non-sensitive samples. Large documents consume embedding quota. If the connection closes during embedding, the server stops before starting another chunk. A database transaction already in progress can still finish.

## Using the chat

Choose a starter question or type a message. Enter sends it and Shift+Enter inserts a line break. The theme follows your system until you choose a theme with the header button.

Drop a PDF or TXT onto the sidebar or use the paperclip. On phones, open the menu to manage the file. Wait for indexing after upload. Confirm before replacing a document. Expand **Sources** to inspect page numbers, similarity scores and passages.

**New chat** clears the current session and keeps the file. Removing the document returns to general chat. The browser stores your session ID and theme. Refreshing the page clears the visible transcript, but the server still uses recent messages for follow-ups. Use New chat to start fresh.

## Troubleshooting

- **Disconnected** — The UI retries briefly while the API starts. Check the API logs for `Vector index ready`, verify the backend URL and open http://localhost:4000/health before clicking Retry.
- **No sources** — Try a question that uses words from the document. Inspect `/search?question=refund&k=3` after indexing. Scores measure similarity, not factual accuracy.
- **Upload failed** — Check the file format and size. Choose a PDF with selectable text or a nonblank UTF-8 text file. If the connection dropped during indexing, refresh to check the current file before retrying.
- **Message failed** — Your text returns to the composer. Check the error before sending again. Chat and upload requests are never retried automatically.

## Manual test checklist

Use disposable samples. Replacing or removing a file clears history across all sessions. Live requests use Gemini quota.

- [ ] In **General chat**, send “weather of Indore” and look for the weather chip. Send “hello” in the same chat and verify the new reply has no chip. With a document loaded, verify a weather question never triggers a live lookup.
- [ ] With no document, ask “What is an API?” then “Give me an example.” Check that the second answer follows the first.
- [ ] Upload `docs/sample.txt` twice. Confirm the second upload is skipped. Ask “How many days do I have to get a refund?” and verify the seven-day rule against the page 1 source.
- [ ] Ask “What is the capital of France?” in document mode. Check for the document-only fallback.
- [ ] Click **New chat** and verify the file stays loaded. Cancel a replacement and check the original file stays active.
- [ ] Replace the file with a multi-page PDF. Ask for a fact on page 2, then expand Sources and inspect the page, score and passage.
- [ ] Drop two files together and try a blank TXT. Verify neither changes the active file.
- [ ] Open two tabs. Change the document in one, then try sending a question from the older tab. Verify that the file card updates and your question stays in the composer.
- [ ] On a phone, open the drawer, toggle the theme, remove the file and confirm general chat works again.
