# DocMind project memory
Read this first each session. Open only relevant files. Update this and README.md each phase, run installs, syntax checks, tests and frontend build, then stop for "continue".

Node ESM, Express 5, Mongoose, Atlas Vector Search, Gemini, React and Vite. One shared file, no auth or streaming. Keep DNS workaround, existing database and chunks_vector_index (chunks.embedding, 768 cosine). No extra index or standalone script.

## File map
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
- frontend/src/App.jsx — legacy upload and ask form.
- frontend/src/App.css — legacy form styles.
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
npm install and npm run dev in each package. Backend npm test and node --check per JS file, no build. Frontend npm run build.
Done — Phase A. Installs, syntax, four offline tests, two-page PDF extraction smoke check and legacy Vite build passed. No live Atlas/Gemini tests. Index lag and low scores may block summaries. Large uploads cost one embedding per chunk.
In progress — waiting for user "continue".
Next — B React redesign per original brief. Persist crypto.randomUUID() in localStorage, use /chat, new chat, confirm replacement, drawer, themes, markdown, citations, tools, progress, examples and responsive checks. Stop again. C polish, README diagram, final memory, setup, four resume bullets and checklist.
