# DocMind project memory
Read this first each session. Open only relevant files. Keep this and README.md current. All three requested phases are complete.

Node ESM, Express 5, Mongoose, Atlas Vector Search, Gemini, React and Vite. One shared file, no auth or streaming. Keep DNS workaround, existing database and chunks_vector_index (chunks.embedding, 768 cosine). No extra index or standalone script.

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
- frontend/src/api.js — session storage, bounded startup retry, JSON requests and XHR progress.
- frontend/src/Sidebar.jsx — branding, new chat, file card, dropzone and help.
- frontend/src/Welcome.jsx — original SVG illustration and mode-specific starters.
- frontend/src/Chat.jsx — composer, Markdown answers, tools and sources.
- backend/server.test.js — offline HTTP, chunking and Gemini loop tests.

## API (JSON unless noted)
- GET /health or / → {status:"ok"}.
- GET /document → {file,pageCount,chunksSaved,revision} or null.
- POST /upload multipart file (.pdf or UTF-8 .txt, 10 MB) → same info plus skipped.
- DELETE /document or /reset → {mode:"general"}, clears file and sessions.
- POST /chat or /ask {sessionId,message} → {answer,sources,toolsUsed,mode}. Legacy /ask {question} is stateless. Modes general/document.
- DELETE /chat/:sessionId → {cleared:true}.
- GET /search?question=...&k=3 → [{source,page,content,score}], same format as sources.
- Errors {error}. 60 requests/IP/min. One chat or mutation at a time, otherwise 409. Browser origins limited to localhost and loopback. Optional X-Document-Revision on mutations (revision or general) returns 412 with {error,document} if stale.

## Storage and decisions
- documents singleton _id=current, file, pageCount, chunksSaved, hash (SHA-256), revision (UUID).
- pages has page (1-based), text, revision. TXT counts as one page.
- chunks has source, page, content, embedding, revision. Post-filter by revision. Only check the existing vector index at startup.
- sessions has _id=sessionId, revision and messages[{role,text}] capped at ten. General revision is "general".
- General chat only — Gemini chooses get_weather(city) for current weather or temperature. Max three model turns. Normal replies have empty toolsUsed. The Weather · Open-Meteo chip indicates an attempted lookup. No extra env vars. Never expose this tool when a PDF or TXT is loaded.
- Skip duplicate bytes. Prepare embeddings first, transactionally delete prior chunks/pages/metadata/history and insert new data. Legacy chunks need re-upload. No OCR.
- Gemini writes search_document query from history. Top 3, best score >= MIN_SCORE 0.75 plus PDF-only prompt, read_pages (max 10) and get_document_overview. Five model turns max. Preserve thought signatures.

## Commands and status
backend/.env (ignored) needs PORT (default 4000), MONGODB_URI, GEMINI_API_KEY, GEN_MODEL, EMBED_MODEL (moved original value here). Never hardcode models or keys.
Install once in root, backend and frontend with npm install. Run npm run dev from rag-js to launch both servers together. Ctrl+C stops both. Root npm test runs backend tests and npm run build builds the UI. Use node --check for JS files.
Optional frontend/.env VITE_API_URL defaults to http://localhost:4000. LocalStorage docmind-session and docmind-theme persist across refresh. Transcript is in memory only, backend keeps history.
Done — A backend and B React UI. Root npm run dev verified with live Atlas index ready and HTTP 200 from both /health and Vite. Two-page extraction smoke check passed. Index lag and low scores may block summaries. Large uploads cost one embedding per chunk.
Done — C error and empty states, single-file drop validation, startup retry for GET /document only, clear blank-file errors, README architecture, setup and manual checklist. Installs, JS syntax checks, five offline backend tests and Vite build passed. Mocked Chrome checks covered desktop delayed startup and uploads, phone offline recovery and draft restoration.
Final review — 7 offline tests, build, syntax and two-tab Chrome checks against Express with in-memory services passed. Stale tabs cannot change the wrong file through the UI. Disconnects stop subsequent embedding calls. Live Gemini general chat, 768-dimensional query embedding and function calling with a synthetic passage passed. Live Atlas vector query ran on an empty document state. Retrieval against an indexed sample remains unverified.
Weather update — 11 offline tests, syntax checks and build passed. Live Indore lookup returned current conditions via Gemini and Open-Meteo.
In progress — none.
Next — optional live README checklist with disposable samples. Existing document and histories are shared. Do not overwrite real data for tests.
