# DocMind project memory
Read this first each session. Open only relevant files. Update this and README.md each phase, run installs, syntax checks, tests and frontend build, then stop for "continue".

Node ESM, Express 5, Mongoose, Atlas Vector Search, Gemini, React and Vite. One shared file, no auth or streaming. Keep DNS workaround, existing database and chunks_vector_index (chunks.embedding, 768 cosine). No extra index or standalone script.

## File map
- package.json — starts both dev servers with concurrently.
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
- backend/chunker.js — text splitting.
- backend/embedDemo.js — pre-existing embedding example.
- frontend/package.json — UI dependencies and scripts.
- frontend/package-lock.json — pinned UI dependencies.
- frontend/index.html — Vite entry page.
- frontend/vite.config.js — React plugin.
- frontend/src/main.jsx — React mount.
- frontend/src/App.jsx — mode, requests, theme, replacement dialog and state.
- frontend/src/App.css — responsive layout, themes and animations.
- frontend/src/api.js — session storage, JSON requests and XHR progress.
- frontend/src/Sidebar.jsx — branding, new chat, file card, dropzone and help.
- frontend/src/Welcome.jsx — original SVG illustration and mode-specific starters.
- frontend/src/Chat.jsx — composer, Markdown answers, tools and sources.
- backend/server.test.js — offline HTTP, chunking and Gemini loop tests.

## API (JSON unless noted)
- GET /health or / → {status:"ok"}.
- GET /document → {file,pageCount,chunksSaved} or null.
- POST /upload multipart file (.pdf or UTF-8 .txt, 10 MB) → same info plus skipped.
- DELETE /document or /reset → {mode:"general"}, clears file and sessions.
- POST /chat or /ask {sessionId,message} → {answer,sources,toolsUsed,mode}. Legacy /ask {question} is stateless. Modes general/document.
- DELETE /chat/:sessionId → {cleared:true}.
- GET /search?question=...&k=3 → [{source,page,content,score}], same format as sources.
- Errors {error}. 60 requests/IP/min. One chat or mutation at a time, otherwise 409.

## Storage and decisions
- documents singleton _id=current, file, pageCount, chunksSaved, hash (SHA-256), revision (UUID).
- pages has page (1-based), text, revision. TXT counts as one page.
- chunks has source, page, content, embedding, revision. Post-filter by revision. Only check the existing vector index at startup.
- sessions has _id=sessionId, revision and messages[{role,text}] capped at ten. General revision is "general".
- Skip duplicate bytes. Prepare embeddings first, transactionally delete prior chunks/pages/metadata/history and insert new data. Legacy chunks need re-upload. No OCR.
- Gemini writes search_document query from history. Top 3, best score >= MIN_SCORE 0.75 plus PDF-only prompt, read_pages (max 10) and get_document_overview. Five model turns max. Preserve thought signatures.

## Commands and status
backend/.env (ignored) needs PORT (default 4000), MONGODB_URI, GEMINI_API_KEY, GEN_MODEL, EMBED_MODEL (moved original value here). Never hardcode models or keys.
Install once in root, backend and frontend with npm install. Run npm run dev from rag-js to launch both servers together. Ctrl+C stops both. Backend npm test and node --check per JS file, no build. Frontend npm run build.
Optional frontend/.env VITE_API_URL defaults to http://localhost:4000. LocalStorage docmind-session and docmind-theme persist across refresh. Transcript is in memory only, backend keeps history.
Done — A backend and B React UI. Inter, Lucide and react-markdown installed. Chrome desktop and phone viewport checks with mocked HTTP passed for themes, sending, drawer, file changes, sources and retry. Offline backend tests and two-page extraction smoke check passed. Root npm run dev verified with live Atlas index ready and HTTP 200 from both /health and Vite. Live Gemini and vector queries untested. Index lag and low scores may block summaries. Large uploads cost one embedding per chunk.
In progress — waiting for user "continue".
Next — Phase C polish error and empty states, README features, Mermaid architecture diagram, setup, API, env and how it works. Final AGENTS update, summary and setup changes, four factual resume bullets and manual test checklist.
