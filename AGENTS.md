# DocMind project memory
Read this first each session. Open only relevant files. Keep this and README.md current. All three requested phases are complete.

Node ESM, Express 5, Mongoose, Atlas Vector Search, Gemini, React and Vite. One or two independent chats per browser, one optional PDF/TXT per chat. Local app without login or streaming. Keep DNS workaround, existing Atlas database and the single chunks_vector_index. No extra index or standalone script.

## File map
- package.json — starts both dev servers with concurrently and forwards test and build commands.
- package-lock.json — pinned dev launcher dependencies.
- AGENTS.md — project memory and phase handoff.
- README.md — setup and API guide.
- .gitignore — excludes dependencies, build output and secrets.
- docker-compose.yml — legacy Atlas Local service, unused for this upgrade.
- docs/sample.txt — refund and course test data.
- backend/.env — ignored local settings.
- backend/package.json — server dependencies and scripts.
- backend/package-lock.json — pinned server dependencies.
- backend/server.js — Express routes, uploads and startup.
- backend/db.js — Mongoose storage and vector search.
- backend/ai.js — Gemini embeddings and tool loop.
- backend/weather.js — keyless Open-Meteo geocoding and forecast using fetch, WMO descriptions and a shared five-second timeout.
- backend/chunker.js — text splitting.
- backend/embedDemo.js — pre-existing embedding example.
- frontend/package.json — UI dependencies and scripts.
- frontend/package-lock.json — pinned UI dependencies.
- frontend/index.html — Vite entry page.
- frontend/vite.config.js — React plugin.
- frontend/src/main.jsx — React mount.
- frontend/src/App.jsx — mode, requests, theme, replacement dialog and state.
- frontend/src/App.css — responsive layout, themes and animations.
- frontend/src/api.js — browser client ID, startup retry, scoped requests and upload progress.
- frontend/src/Sidebar.jsx — chat list, limit tooltip, file controls and help on desktop and mobile.
- frontend/src/Welcome.jsx — original SVG illustration and mode-specific starters.
- frontend/src/Chat.jsx — composer, Markdown answers, tools and sources.
- backend/server.test.js — offline HTTP, chunking and Gemini loop tests.

## API (JSON unless noted)
Send X-Client-Id on /chats routes. The UI sends X-Document-Revision (revision or general) on changes to existing chats. No legacy unscoped routes.
- GET /health → {status:"ok"}.
- GET /chats → summaries, auto-create if empty. POST /chats → 201 summary or 409 when full.
- DELETE /chats/:chatId → remaining summaries, auto-create after last deletion.
- GET /chats/:chatId/messages → {chat,messages} for the current transcript.
- POST /chats/:chatId/upload multipart file (PDF/UTF-8 TXT, 10 MB) → {chat,skipped}.
- DELETE /chats/:chatId/document → updated general-mode chat.
- POST /chats/:chatId/chat {message} → {chat,answer,sources,toolsUsed,mode}.
- Errors {error}. Unknown or foreign chat 404, busy chat 409, stale document 412. Loopback origins, 60 requests/IP/min.

## Storage and decisions
- chats holds chatId (UUID), clientId, title, createdAt, updatedAt, document (null or name, pages, hash, revision). Two possible internal _id slots per client enforce the limit. New public UUID on reuse. Title from first 30 characters or filename.
- sessions keyed by _id=chatId. Store full current messages with role, text, mode, sources and toolsUsed. Send only the last ten messages to Gemini.
- pages and chunks include chatId, revision, 1-based page. Pages store text. Chunks store source, content and embedding. Vector prefilter by chatId, post-filter by revision.
- Startup replaces an outdated chunks_vector_index in place by dropping and recreating the same name (chunks.embedding, 768 cosine and filter chatId). Wait until queryable. Never auto-delete legacy data. Old chunks without chatId are excluded. See README for one-time cleanup.
- UI uses docmind-client, docmind-active-chat and docmind-theme in localStorage. Browser IDs separate clients without authentication. Confirm deletion and replacement. Preserve drafts while switching.
- General chat only — Gemini chooses get_weather(city) for current weather or temperature. Max three model turns. Normal replies have empty toolsUsed. The Weather · Open-Meteo chip indicates an attempted lookup. No extra env vars. Never expose this tool when a PDF or TXT is loaded.
- Skip duplicate file bytes in the same chat. Embed before replacing data transactionally. File changes clear only that chat's session and file data. No OCR.
- Gemini writes search_document query from history. Top 3, best score >= MIN_SCORE 0.75 plus PDF-only prompt, read_pages (max 10) and get_document_overview. Five model turns max. Preserve thought signatures.

## Commands and status
backend/.env (ignored) needs PORT (default 4000), MONGODB_URI, GEMINI_API_KEY, GEN_MODEL, EMBED_MODEL (moved original value here). Never hardcode models or keys.
Install once in root, backend and frontend with npm install. Run npm run dev from rag-js to launch both servers together. Ctrl+C stops both. Root npm test runs backend tests and npm run build builds the UI. Use node --check for JS files.
Optional frontend/.env VITE_API_URL defaults to http://localhost:4000.
Done — Two chats, scoped API, history restoration, index migration, desktop and mobile sidebar, README. 12 offline tests, production build and JS syntax passed. Live Atlas tests with temporary synthetic vectors verified scoped retrieval, history and deletion. Test records cleaned up. Chrome desktop/mobile used a generated PDF with real Express routes and simulated storage and AI. Prior live Gemini and weather checks passed.
Known issues — Atlas indexing can lag after upload. Large files use one embedding request per chunk. Browser IDs do not recover after clearing site storage.
In progress — none.
Next — optional live end-to-end PDF + Gemini checklist in README. Use disposable samples only.
