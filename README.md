# DocMind RAG

Without a file, Gemini answers general questions. With a file, it searches the current PDF or TXT and answers from that document. The responsive React chat includes Markdown, tool activity, expandable sources, example questions, and light and dark themes.

## Features

- Keep one or two independent chats per browser. Each has its own messages and an optional PDF or TXT file.
- Switch chats from the sidebar or mobile drawer. Reloading restores the last active chat, its messages, tool chips and citations.
- Ask for current weather or temperature in general chat. The **Weather · Open-Meteo** chip shows when Gemini used the weather tool.
- Drop a document into the sidebar, follow upload progress and confirm replacements. Duplicate uploads skip embedding.
- Gemini uses the last ten messages of the active chat for follow-ups. A new chat starts empty in general mode.
- Inspect tool activity, page numbers, matching passages and vector similarity scores.

## Architecture

```mermaid
flowchart TD
    UI[React + Vite] -->|Select chat, upload, send, delete| API[Express 5]
    API -->|PDF or TXT| Parse[Extract pages and split text]
    Parse -->|Chunks| Embed[Gemini embeddings]
    Embed -->|768-dimensional chunk vectors| Atlas[(MongoDB Atlas)]
    API <-->|Chats, files and history by chatId| Atlas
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

Use Node.js 22.13+ or 24 and the existing MongoDB Atlas database. The database user needs access to read and write application data and manage the vector index. Startup checks the existing `chunks_vector_index` on `chunks`. If its definition is outdated, startup drops that index, waits for removal and recreates it under the same name. If it is missing, startup creates it. No second search index is used. Wait for **Vector index ready** before opening the UI.

```json
{
  "fields": [
    { "type": "vector", "path": "embedding", "numDimensions": 768, "similarity": "cosine" },
    { "type": "filter", "path": "chatId" }
  ]
}
```

**One-time cleanup after upgrading** — Old chunks without `chatId` cannot be found by the new search. Back up anything you need, then review and delete legacy records once in Atlas. In the project’s `chunks` and `pages` collections, filter for `{ "chatId": { "$exists": false } }`. Review the former `documents` singleton with `_id: "current"` separately. Keep current chats and sessions. Sessions use the chat ID as `_id`, so the missing-field filter is inappropriate there. Upload your files again in the intended chats. Startup leaves legacy data intact.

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

## Chats and storage

- **chats** stores `chatId`, `clientId`, `title`, `createdAt`, `updatedAt` and `document` (null or name, pages, hash and revision). Two possible internal MongoDB keys per browser enforce the limit. Each new chat gets a fresh public ID.
- **sessions** stores one transcript per chat with `_id = chatId`. Messages include role and text. Model replies also keep mode, tools and sources. The UI restores the full current transcript. Only the latest ten messages go into the model context.
- **chunks** and **pages** store `chatId` and file revision alongside the passage or page text. Vector search filters on `chatId` before ranking. A revision check excludes previous uploads while Atlas updates the index.
- The browser stores `docmind-client`, `docmind-active-chat` and the theme in localStorage. Clearing browser data loses the link to that browser’s chats. This is local browser separation without login or authentication. Keep this app on a trusted machine.

## API

Send the browser’s `X-Client-Id` header on all chat routes. It accepts 1–128 letters, digits, underscores or hyphens. Unknown chats and chats belonging to another client return 404. Public chat summaries include the title, chat ID, timestamps and optional document name, page count and revision. All responses are JSON.

| Method | Path | Input | Response |
|---|---|---|---|
| GET | /health | — | {status: "ok"} |
| GET | /chats | — | Chat summaries, creating one if empty |
| POST | /chats | — | 201 with new chat or 409 at the two-chat limit |
| DELETE | /chats/:chatId | — | Remaining chats, creating one if the last was deleted |
| GET | /chats/:chatId/messages | — | {chat, messages} |
| POST | /chats/:chatId/upload | Multipart field file, PDF or UTF-8 TXT up to 10 MB | {chat, skipped} |
| DELETE | /chats/:chatId/document | — | Updated chat in general mode |
| POST | /chats/:chatId/chat | JSON {message}, 1–4,000 characters | {chat, answer, sources, toolsUsed, mode} |

The UI sends `X-Document-Revision` on changes to an existing chat. Its value is the current document revision or `general`. HTTP 412 means another tab changed the file. Check the refreshed chat before trying again. A busy chat returns 409. The API allows 60 requests per IP per minute. Errors include an `error` message. The old unscoped endpoints have been removed.

## How it works

### Weather in general chat

With no file loaded, Gemini can call `get_weather(city)` for current weather or temperature. Ordinary messages get a direct reply. The backend uses [Open-Meteo geocoding](https://open-meteo.com/en/docs/geocoding-api) to find the first matching city and the [forecast API](https://open-meteo.com/en/docs) for its local day. Only the city and coordinates are sent to Open-Meteo. No additional API key is needed.

The tool returns city, country, conditions, current and feels-like temperatures, humidity, wind, today's low and high, and peak precipitation probability. The two requests share a five-second timeout. Missing cities and service failures are reported to Gemini. The general chat loop allows up to three model turns. When a PDF or TXT file is loaded, Gemini can only use the document tools.

### Document chat

- Each chat can have one document. Adding, replacing or removing a file clears only that chat’s transcript. Duplicate uploads preserve the transcript.
- Matching SHA-256 hashes skip indexing. Otherwise the server extracts numbered pages (TXT is one page), splits around paragraphs and sentences with a 500-character target and about 100 characters of overlap, then embeds each chunk. A transaction deletes the previous data before inserting the replacement. Scans without text need OCR.
- In document mode Gemini writes a search query from the conversation. The server requires a top-three score of at least 0.75 before allowing a grounded answer. It can provide the first page and metadata or read up to ten pages per call. The loop allows five model turns. Sources are vector matches. Page reads have no independent similarity score.
- If evidence is missing, the intended reply is “I couldn't find that in your document. Remove the PDF to chat about anything else.” Broad summaries may miss the threshold. Atlas indexing can lag briefly after upload.
- This is a local, unauthenticated project. Use localhost or a loopback address in your browser. Keep the API off public networks. File text and messages are sent to Gemini. Use non-sensitive samples. Large documents consume embedding quota. If the connection closes during embedding, the server stops before starting another chunk. A database transaction already in progress can still finish.

## Using the chat

Choose a starter question or type a message. Enter sends it and Shift+Enter inserts a line break. The theme follows your system until you choose a theme with the header button.

Drop a PDF or TXT onto the sidebar or use the paperclip. On phones, open the menu to manage the file. Wait for indexing after upload. Confirm before replacing a document. Expand **Sources** to inspect page numbers, similarity scores and passages.

**New chat** adds the second chat. The title starts as “New chat” and changes to the first 30 characters of your first message or the uploaded filename. With two chats the button is disabled. Hover over a chat, use keyboard focus or open the mobile drawer to reveal its trash button. Confirming deletion removes that chat’s messages, pages, chunks and metadata. Deleting the final chat leaves one empty chat.

## Troubleshooting

- **Disconnected** — The UI retries briefly while the API starts. Check the API logs for `Vector index ready`, verify the backend URL and open http://localhost:4000/health before clicking Retry.
- **No sources** — Try a question that uses words from the document. Wait briefly for indexing after an upload. Scores measure similarity, not factual accuracy.
- **Upload failed** — Check the file format and size. Choose a PDF with selectable text or a nonblank UTF-8 text file. If the connection dropped during indexing, refresh to check the current file before retrying.
- **Message failed** — Your text returns to the composer. Check the error before sending again. Chat and upload requests are never retried automatically.

## Manual test checklist

Use disposable samples. Live requests use Gemini quota.

- [ ] Begin with one chat. Upload a PDF with selectable text and ask a question with a known answer. Check the filename, tool chip and page citation.
- [ ] Click **New chat**. Ask “What is an API?” in the second chat. Verify general mode, a message-based title and the disabled button tooltip “Max 2 chats. Delete one to start a new one.”
- [ ] Ask “weather of Indore” in general chat and check the weather chip. Ask “hello” and check the new reply has no chip. With a PDF loaded, a weather question must never trigger a live lookup.
- [ ] Switch back and forth. Confirm the correct transcript, document, mode and sources. Refresh while the PDF chat is active and check that it reopens.
- [ ] Cancel a deletion, then confirm it. The other chat should retain its messages and file. Reload, then create another chat. Delete both in turn to verify the fresh empty chat.
- [ ] Open a separate browser profile and check that it starts with its own empty chat.
- [ ] Upload docs/sample.txt twice, verify the duplicate is skipped and ask about the seven-day refund rule. Ask an unrelated question to check the fallback.
- [ ] Cancel a replacement and check that the original file stays active.
- [ ] Drop two files together and try a blank TXT. Verify neither changes the active file.
- [ ] Open two tabs. Change the document in one, then try sending a question from the older tab. Verify that the file card updates and your question stays in the composer.
- [ ] On a phone, open the drawer, toggle the theme, remove the file and confirm general chat works again.
