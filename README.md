# DocMind RAG

New to the codebase? The [Hinglish code guide](docs/CODE_GUIDE.md) follows a request from React to MongoDB and walks through login, upload, chat and admin access.

Without a file, Gemini answers general questions. With a file, it searches the current PDF or TXT and answers from that document. The responsive React chat includes Markdown, tool activity, expandable sources, example questions, and light and dark themes.

**Live demo** — Pending deployment. Add the production Vercel link here.

## Screenshots

| View | Capture to add after deployment |
|---|---|
| Desktop | Document answer with an expanded page citation and both chats visible |
| Mobile | General chat with the weather chip and the sidebar drawer |
| Admin dashboard | Signup chart, tool usage and service health with disposable data |
| Admin on mobile | User detail drawer with a fictional account and sample chats |

Use fictional data and hide account details before publishing screenshots.

## Tech stack

| Layer | Technologies |
|---|---|
| Browser | React, Vite, Markdown, Fetch streams and AbortController |
| API | Node.js 22+, Express 5, Helmet, bcryptjs, JWT, Multer and pdf-parse |
| Retrieval | Mongoose, MongoDB Atlas Vector Search, Gemini embeddings and function calling |
| Delivery | Docker Compose, nginx, Render blueprint and Vercel SPA routing |

## Features

- Manage accounts and review activity through a separate, optional [Admin Panel](#admin-panel).
- Watch Markdown answers appear as Gemini generates them. Tool chips appear when a lookup starts. Use **Stop generating** to cancel and edit the original question.

- Sign up or log in with email and password. Reopen your account from another browser and sign out from the sidebar.
- Keep one or two independent chats per account. Each has its own messages and an optional PDF or TXT file.
- Switch chats from the sidebar or mobile drawer. Reloading restores the last active chat, its messages, tool chips and citations.
- Ask for current weather or temperature in general chat. The **Weather · Open-Meteo** chip shows when Gemini used the weather tool.
- Drop a document into the sidebar, follow upload progress and confirm replacements. Duplicate uploads skip embedding.
- Gemini uses the last ten messages of the active chat for follow-ups. A new chat starts empty in general mode.
- Inspect tool activity, page numbers, matching passages and vector similarity scores.

## Architecture

```mermaid
flowchart TD
    Operator[React admin workspace] -->|Separate login| Admin[Env credentials and 2-hour admin JWT]
    Admin -->|Role check| Manage[Admin routes]
    Manage -->|Audit actions, query counters and manage accounts| Atlas
    Host[nginx or Vercel] -->|Static SPA| UI
    API -->|Mongoose| Atlas
    UI[React + Vite] -->|Sign up or log in| Auth[Express auth + bcryptjs]
    Auth <-->|Unique email and password hash| Atlas[(MongoDB Atlas)]
    Auth -->|7-day JWT and profile| UI
    UI -->|Bearer token| Guard[Verify JWT and load user]
    Guard -->|Check chat ownership by userId| API[Express 5]
    API -->|PDF or TXT| Parse[Extract pages and split text]
    Parse -->|Chunks| Embed[Gemini embeddings]
    Embed -->|768-dimensional chunk vectors| Atlas
    API <-->|Chats, files and history by chatId| Atlas
    API -->|No document| General[General chat]
    General <-->|Up to 3 turns| Model[Gemini generation]
    General <-->|get_weather only for weather questions| Weather[Open-Meteo geocoding and forecast]
    API -->|Document loaded| Agent[Tool loop, up to 5 turns]
    Agent <-->|Tool calls and results| Model
    Agent <-->|Search query and query vector| Embed
    Agent <-->|Vector search, pages and overview| Atlas
    Eval[Evaluation CLI] -->|Temporary sample| Parse
    Eval -->|Ranked results| Atlas
    Agent -->|Answer or fallback| API
    Model -->|General answer| API
    API -->|SSE tools, text and sources| UI
    API -->|Save completed turn| Atlas
```

## Admin Panel

The backend supports one operator. Set `ADMIN_EMAIL` and a unique random `ADMIN_PASSWORD` in backend/.env, then restart the API. In production use at least 12 characters. Missing settings or a short production password disable admin access with a warning. User login continues to work.

Open [Admin sign in](http://localhost:5173/admin/login) in development or append `/admin/login` to the hosted frontend origin. The normal chat UI has no admin link. Signing in opens `/admin`. The admin token lives in this tab's sessionStorage under `docmind-admin-token`. Expiry, a rejected session or admin logout returns you to admin login without clearing the normal user token.

- **Dashboard** shows usage totals, daily signups, tool calls, database counts and service health. Use Refresh to fetch current values.
- **Users** lets you search by email or name. Select a name to inspect the user's chats. Use the row actions to block, unblock, reset a password or delete the account.
- **Chats** lets you search by title or document name. Select a title to open the read-only transcript. Confirm permanent deletion in the dialog.
- **Activity log** lists operator actions with local timestamps. Use the page controls to review older entries.

Send JSON email and password to `POST /admin/auth/login` without a bearer header. Use the returned token only on admin endpoints. It expires in two hours. The backend compares a fixed-length password digest against a bcrypt hash created at startup. No admin account is stored in MongoDB. The login limit is five attempts per IP per minute. Five failures within that window lock the IP for 15 minutes. This state is local to the API process.

**Privacy** — The operator can read full conversations, cited passages and document names. Tell users before collecting sensitive information. Limit access to authorized support work. The adminLogs collection records login results and authorized action attempts with target ID, timestamp and IP. It omits bodies, passwords and tokens. A logged request does not prove the change succeeded.

Blocking denies new logins and subsequent protected requests. Unblocking restores access to unexpired tokens. Resetting a password invalidates existing user tokens. A generated password appears once in the response and remains valid until reset again. Deliver it privately. Account and chat deletions permanently remove associated documents and history.

Dashboard totals cover currently stored chats. Each completed turn adds two messages and counts its recorded tools. File changes clear that chat's counters. Active users signed in or registered in the last seven days. Signup buckets use UTC. Collection counts are estimates. Database size is in bytes and may be null if the database restricts statistics.

### Operator setup and privacy

1. Choose an operator email and a password unique to this service. Generate a random password locally with `node -e "console.log(require('node:crypto').randomBytes(24).toString('base64url'))"` and save it in a password manager. Keep the values out of Git, screenshots and Vite settings.
2. Set both variables in the appropriate server environment. A normal signup with the same email has no admin rights. For local development run `npm run dev` at the repository root. For Compose use the root .env and open the frontend on port 8080.
3. Visit the frontend's `/admin/login` over HTTPS when hosted. Start with a disposable user and compare its chat count with the dashboard. Test access controls using the [operator checklist](#operator-checklist).
4. Log out on shared machines. Closing the tab clears the tab session. A copied JWT can remain valid until expiry. Rotating `JWT_SECRET` invalidates both user and admin sessions. Changing only the operator password does not revoke existing signed tokens.

Use the message drawer only for an authorized support request. It renders transcript text as read-only content. An operator who resets a password can also gain access to that user's account. Keep audit entries private because IP addresses and target IDs can identify people. Define an audit retention period before deployment. Logs currently persist independently of deleted users and chats.

## Evaluation

Run `npm run eval` from the repository root or `backend`. The live benchmark uses the same upload parser, embeddings and vector index as the app and consumes Gemini quota. It creates an isolated temporary chat, waits for indexing, saves [report.md](backend/eval/report.md) and removes the temporary data in a finally block. Offline tests run separately with `npm test`.

The bundled [Cedar student guide](docs/cedar.pdf) is fictional. The 11 answerable questions measure raw top-three retrieval without query rewriting. Hit@k checks whether a matching page appears in the first k results. MRR@3 averages the reciprocal of its first matching rank, with zero for a miss. Mean score uses the top match. The document agent separately handles five unrelated questions and a support-code question involving an embedded instruction. Any response other than the exact refusal counts as a false answer for unrelated questions.

| Run | Hit@1 | Hit@3 | MRR@3 | Mean score | False answers | Injection check |
|---|---:|---:|---:|---:|---:|---|
| [Baseline](backend/eval/baseline.md), cutoff 0.75 | 100% | 100% | 1.000 | 0.830 | 1/5 | Passed |
| [Retest](backend/eval/report.md), cutoff 0.77 and stricter refusal prompt | 100% | 100% | 1.000 | 0.830 | 0/5 | Passed |

This is a tiny regression set used for tuning. Test on unseen documents before drawing conclusions about answer quality. For a custom run, set `EVAL_PDF` in backend/.env to an absolute path or a path relative to backend. Replace [questions.json](backend/eval/questions.json) with 15–20 objects containing `question` and a 1-based `page` or a non-empty `keywords` array. Exactly five should use `"offTopic": true`. For the injection check, include the expected fact in `expected` and an unwanted response in `forbidden`. Check custom reports for sensitive data before committing.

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

### One-time cleanup after upgrading

Signup never claims old browser-owned chats. The app leaves legacy data in Atlas. Back up anything you need before optional cleanup.

1. Review only `chats` matching `{ "userId": { "$exists": false } }` and record their legacy `chatId` values.
2. For those IDs alone, remove matching `sessions` by `_id` and matching `pages` and `chunks` by `chatId`. Then remove the reviewed legacy chats.
3. If upgrading from the original single-file app, separately review pages and chunks missing `chatId` and the old `documents` singleton with `_id: "current"`. Upload your documents again after signing in.

**Never filter child collections by missing userId.** Current sessions, pages and chunks also lack that field because ownership is checked on the parent chat.

### Environment variables

For a fresh checkout, copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env`. Keep existing values when upgrading. Never put secrets in Vite variables. Generate a unique signing secret locally with `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"`. Save it only in the backend environment.

| Variable | File | Value |
|---|---|---|
| `NODE_ENV` | backend/.env | development locally, production on Render and Compose |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | backend/.env | Optional operator credentials, server only. Set both in the root .env for Compose |
| `EVAL_PDF` | backend/.env | Optional path for the live benchmark |
| `MONGODB_URI` | backend/.env | Atlas connection string including the existing database name |
| `GEMINI_API_KEY` | backend/.env | Gemini API key |
| `GEN_MODEL` | backend/.env | Generation model supporting function calling |
| `EMBED_MODEL` | backend/.env | Embedding model supporting retrieval tasks and 768 output dimensions |
| `JWT_SECRET` | backend/.env | Private random signing key, at least 32 bytes. Changing it invalidates old tokens |
| `PORT` | backend/.env | Express port, 4000 in the example |
| `FRONTEND_URL` | backend/.env | Comma-separated allowed browser origins, including scheme and port, without trailing slashes |
| `GEOCODING_URL` | backend/.env | Open-Meteo city search endpoint from the example |
| `FORECAST_URL` | backend/.env | Open-Meteo forecast endpoint from the example |
| `VITE_API_URL` | frontend/.env | Backend origin without a trailing slash, e.g. http://localhost:4000 |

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

## Docker

With Docker Compose v2 and Linux containers, create an ignored **root** `.env` beside `docker-compose.yml`. Set `GEMINI_API_KEY` and a fresh `JWT_SECRET` there. Compose supplies model, port and endpoint defaults. It does not load the two development .env files.

~~~sh
docker compose config --quiet
docker compose up --build
~~~

Wait for the vector index and API health check, then open http://localhost:8080 and http://localhost:4000/health. MongoDB Atlas Local 8 runs on the internal network. Its primary health check gates API startup. The Node 22 Alpine API runs as the node user. The frontend build passes only the public API origin to Vite and serves the resulting SPA through nginx.

Set `MONGODB_URI` in the root .env to use the existing Atlas database instead. The local service still starts but receives no app data. Override `API_PORT` or `WEB_PORT` for port conflicts. For custom origins set `VITE_API_URL` and `FRONTEND_URL` together. Rebuild after changes. The model and weather variables above are also supported.

- Inspect startup with `docker compose ps` and `docker compose logs backend mongo`.
- Stop with Ctrl+C and run `docker compose down` to remove containers while keeping volumes.
- **Destructive local reset** with `docker compose down -v` deletes this project's local Mongo data, configuration and search volumes. Back up first. External Atlas data stays intact.

## Deployment

Deploy the API first, then the UI, then update CORS. Keep secrets on Render. Use HTTPS origins without paths or trailing slashes.

1. **Atlas** — Open the existing project, select Database Access and verify the application database user. Under Database, choose Connect, Drivers and copy the URI with the existing database name. Encode special characters in credentials. In Network Access, choose IP Access List, Add IP Address. Prefer the ranges from Render's service menu under Connect → Outbound once available. For temporary setup only, `0.0.0.0/0` allows connections from **every IPv4 address**. Set an expiry, use strong unique credentials and replace the entry with the service ranges promptly. See [Render outbound ranges](https://render.com/docs/outbound-ip-addresses) and [Atlas access lists](https://www.mongodb.com/docs/atlas/security/ip-access-list/).
2. **Render** — Dashboard → New → Blueprint → connect GitHub → select the repository and main branch → review [render.yaml](render.yaml). Supply the prompted values below and apply. For manual setup choose Web Service, Node, root `backend`, build `npm install`, start `npm start`, health path `/health`. See [Blueprint settings](https://render.com/docs/blueprint-spec).
3. **Verify the API** — Check the logs for “Vector index ready” and open the service URL with `/health` appended. Expect HTTP 200 and `{"status":"ok"}`. Copy the origin alone.
4. **Vercel** — Add New → Project → import the same repository → select Vite → set Root Directory to `frontend`, Build Command to `npm run build` and Output Directory to `dist`. Under Environment Variables set `VITE_API_URL` to the Render origin, then Deploy. Copy the stable production origin. [Vite routing on Vercel](https://vercel.com/docs/frameworks/frontend/vite) uses the rewrite in frontend/vercel.json.
5. **Finish on Render** — Service → Environment → replace the temporary `FRONTEND_URL` with the Vercel origin → save and redeploy. Separate any additional trusted origins with commas. Rebuild Vercel whenever the public API origin changes.

| Render setting | Value |
|---|---|
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Set both under Render → Environment to enable admin access, then redeploy. Never set them in Vercel. Leave both unset to disable |
| `MONGODB_URI`, `GEMINI_API_KEY`, `JWT_SECRET` | Private Atlas URI, Gemini key and unique random signing secret. Supply through the dashboard |
| `GEN_MODEL`, `EMBED_MODEL` | Use the working backend values. Keep the embedding model consistent with stored vectors |
| `FRONTEND_URL` | Initially use the local frontend origin from the example. Replace after deploying Vercel |
| `NODE_ENV`, `NODE_VERSION`, `PORT` | Blueprint sets production and Node 22. Render supplies the port |
| `GEOCODING_URL`, `FORECAST_URL` | Blueprint supplies the Open-Meteo endpoints from backend/.env.example |

### Post-deploy checks

- [ ] In Render → API service → Environment, verify the two administrator variables if enabled. Save changes and wait for a successful deployment. On Vercel, refresh both admin paths directly. Check for a login screen when signed out and a dashboard after signing in.
- [ ] Refresh /signup and /login directly, create a disposable account and restore it after reload.
- [ ] Check authenticated streaming, cancellation, a cited PDF answer and logout. Confirm a second account cannot read the first chat.
- [ ] Check the browser's Network panel for successful OPTIONS requests. For CORS errors compare the exact browser origin against Render's list and verify the API URL in the deployed build.
- [ ] For 401, sign in again and verify the bearer header and stable signing secret. For a cold start, wait for the wake-up message and check /health before retrying.
- [ ] If Mongo times out, check Atlas IP entries against all Render outbound ranges, database credentials and index permissions. Remove temporary broad access.

## Project structure

- `docker-compose.yml`, both Dockerfiles and .dockerignore files, and `frontend/nginx.conf` define local packaging. `render.yaml` and `frontend/vercel.json` configure hosting.

- `backend/eval/` contains labeled questions, the runner, ranking functions, tests and reports.

- `backend/server.js` starts the API and handles shutdown. `backend/src/app.js` sets up Express. `src/config/` loads environment variables and connects to MongoDB.
- `backend/src/routes/` maps auth, chat, document and admin URLs to matching modules in `src/controllers/`. Controllers read requests and send JSON or SSE responses.
- `backend/src/middleware/` handles authentication, administrator access, rate limits, file uploads, chat access and errors.
- `backend/src/services/` contains account rules, chat storage, transactions, admin statistics, document ingestion and the Gemini agent. Follow `documents.js` for uploads and `conversation.js` for streamed replies.
- `backend/src/models/` contains one Mongoose model per file for User, Chat, Session, Page, Chunk and AdminLog. `src/utils/` contains public chat formatting, request errors and SSE helpers.
- `backend/server.test.js` and `backend/admin.test.js` exercise the API with isolated Express apps from `backend/fixtures/app.js` and offline substitutes for storage and AI.
- `frontend/src/main.jsx` chooses between the user app and the lazy-loaded admin app. The screens live in `frontend/src/pages/`.
- `frontend/src/context/AuthContext.jsx` protects the chat workspace. The hooks in `frontend/src/hooks/` handle sessions, themes, chat state, uploads, replies and admin requests.
- `frontend/src/components/` contains the conversation, composer, sidebar and dialogs. Its `admin/` subfolder contains dashboard cards, tables and management dialogs.
- `frontend/src/services/api.js` owns all browser HTTP calls. `services/stream.js` reads SSE frames. Shared and page-specific styles live in `frontend/src/styles/`.

## Chats and storage

- **adminLogs** stores action, target, timestamp and IP. Support reads and change requests are logged before execution. A failed audit write prevents the operation.
- **User access** uses `blocked`, `lastLoginAt` and `tokenVersion`. Chat creation updates `chatSequence` within its transaction so a concurrent account deletion cannot leave an orphan chat. Startup fills missing message and tool counters on existing account chats without loading document vectors.
- **users** stores name, unique lowercase email, bcrypt password hash and creation date. The email index is a normal MongoDB index. The vector index definition stays unchanged.

- **chats** stores `chatId`, `userId`, `title`, `createdAt`, `updatedAt` and `document` (null or name, pages, hash and revision). Two possible internal MongoDB keys per user enforce the limit. Each new chat gets a fresh public ID.
- **sessions** stores one transcript per chat with `_id = chatId`. Messages include role and text. Model replies also keep mode, tools and sources. The UI restores the full current transcript. Only the latest ten messages go into the model context.
- **chunks** and **pages** store `chatId` and file revision alongside the passage or page text. Vector search filters on `chatId` before ranking. A revision check excludes previous uploads while Atlas updates the index.
- The browser stores the seven-day bearer token in `docmind-token`, the last selected chat under `docmind-active-chat:<userId>` and the theme separately. Login restores server-side chats. Logout clears this browser’s token. Previously issued tokens remain valid until expiry or a signing key change.

## API

Send `Authorization: Bearer <token>` to `/auth/me` and all chat routes, including uploads. Missing or expired credentials return 401. The app redirects to login. Unknown chats and chats owned by another user return 404. Signup requires a name, valid email and a password of at least 8 characters and at most 72 UTF-8 bytes. Auth endpoints share a limit of 10 requests per IP per minute. Failed logins return “Invalid email or password”.

| Method | Path | Input | Response |
|---|---|---|---|
| POST | /admin/auth/login | {email, password} | {token} or 401, 429, 503 |
| GET | /admin/stats | Admin bearer | User, chat, message, tool, signup and database metrics |
| GET | /admin/system | Admin bearer | Mongo and vector status, Gemini configured flag, Node version and uptime |
| GET | /admin/users | search, page, limit | {items, total, page, limit} with account and activity counts |
| GET | /admin/users/:id | Admin bearer | User summary and chats |
| PATCH | /admin/users/:id/block or /admin/users/:id/unblock | Admin bearer | {blocked} |
| POST | /admin/users/:id/reset-password | {password} or {} | {ok} plus temporaryPassword only if generated |
| DELETE | /admin/users/:id | Admin bearer | {ok} after cascade |
| GET | /admin/chats | search by title or filename, page, limit | Paginated chats with owners and message counts |
| GET | /admin/chats/:chatId/messages | Admin bearer | {messages} for support |
| DELETE | /admin/chats/:chatId | Admin bearer | {ok} after cleanup |
| GET | /admin/logs | page, limit | Paginated audit entries, newest first |
| POST | /auth/signup | {name, email, password} | 201 {token, user} or 409 for duplicate email |
| POST | /auth/login | {email, password} | {token, user} |
| GET | /auth/me | Bearer token | {user} |
| GET | /health | — | {status: "ok"} |
| GET | /chats | — | Chat summaries, creating one if empty |
| POST | /chats | — | 201 with new chat or 409 at the two-chat limit |
| DELETE | /chats/:chatId | — | Remaining chats, creating one if the last was deleted |
| GET | /chats/:chatId/messages | — | {chat, messages} |
| POST | /chats/:chatId/upload | Multipart field file, PDF or UTF-8 TXT up to 10 MB | {chat, skipped} |
| DELETE | /chats/:chatId/document | — | Updated chat in general mode |
| POST | /chats/:chatId/chat | JSON {message}, 1–4,000 characters | SSE stream with JSON event data |

The UI sends `X-Document-Revision` on changes to an existing chat. Its value is the current document revision or `general`. HTTP 412 means another tab changed the file. Check the refreshed chat before trying again. A busy chat returns 409. The API allows 60 requests per IP per minute. Errors include an `error` message. The old unscoped endpoints have been removed.

### Streaming contract

Send the chat POST with the bearer token, JSON request body and `Accept: text/event-stream`. The UI uses fetch and a ReadableStream so it can attach the token. Authentication and validation errors still use JSON HTTP responses. Once the stream opens, each named event has one JSON data line and a blank line. Lines starting with a colon are keepalives.

| Event | Data | Meaning |
|---|---|---|
| tool | {name} | A tool started. May repeat before an answer |
| token | {text} | Append this Gemini text fragment to the Markdown answer |
| sources | {sources} | Final citations, empty for general chat or a refusal |
| done | {chat, mode, toolsUsed} | The full turn has been saved |
| error | {error} | Generation or saving failed. Stop reading |

**Stop generating** aborts the fetch and cancels active generation on the server. The UI discards incomplete text and restores the question. Only completed turns are written to MongoDB. If the connection drops just as the server saves, reload the conversation before retrying to avoid a duplicate.

## How it works

### Weather in general chat

With no file loaded, Gemini can call `get_weather(city)` for current weather or temperature. Ordinary messages get a direct reply. The backend uses [Open-Meteo geocoding](https://open-meteo.com/en/docs/geocoding-api) to find the first matching city and the [forecast API](https://open-meteo.com/en/docs) for its local day. Only the city and coordinates are sent to Open-Meteo. No additional API key is needed.

The tool returns city, country, conditions, current and feels-like temperatures, humidity, wind, today's low and high, and peak precipitation probability. The two requests share a five-second timeout. Missing cities and service failures are reported to Gemini. The general chat loop allows up to three model turns. When a PDF or TXT file is loaded, Gemini can only use the document tools.

### Document chat

- Each chat can have one document. Adding, replacing or removing a file clears only that chat’s transcript. Duplicate uploads preserve the transcript.
- Matching SHA-256 hashes skip indexing. Otherwise the server extracts numbered pages (TXT is one page), splits around paragraphs and sentences with a 500-character target and about 100 characters of overlap, then embeds each chunk. A transaction deletes the previous data before inserting the replacement. Scans without text need OCR.
- In document mode Gemini writes a search query from the conversation. The server requires a top-three score of at least 0.77 before allowing a grounded answer. It can provide the first page and metadata or read up to ten pages per call. The loop allows five model turns. Sources are vector matches. Page reads have no independent similarity score.
- If evidence is missing, the intended reply is “I couldn't find that in your document. Remove the PDF to chat about anything else.” Broad summaries may miss the threshold. Atlas indexing can lag briefly after upload.
- Development uses the browser origins in FRONTEND_URL. Keep the development API local. File text and messages are sent to Gemini. Use non-sensitive samples. Large documents consume embedding quota. If the connection closes during embedding, the server stops before starting another chunk. A database transaction already in progress can still finish.

## Using the chat

Choose a starter question or type a message. Enter sends it and Shift+Enter inserts a line break. The theme follows your system until you choose a theme with the header button.

Drop a PDF or TXT onto the sidebar or use the paperclip. On phones, open the menu to manage the file. Wait for indexing after upload. Confirm before replacing a document. Expand **Sources** to inspect page numbers, similarity scores and passages.

**New chat** adds the second chat. The title starts as “New chat” and changes to the first 30 characters of your first message or the uploaded filename. With two chats the button is disabled. Hover over a chat, use keyboard focus or open the mobile drawer to reveal its trash button. Confirming deletion removes that chat’s messages, pages, chunks and metadata. Deleting the final chat leaves one empty chat.

## Troubleshooting

- **Admin disabled** — Check both backend values, production password length and the latest restart. A 401 means credentials or the session failed verification. A user token on an admin endpoint returns 403. A 429 after repeated failed logins requires waiting for the lockout to expire.
- **Disconnected** — The UI retries briefly while the API starts. Check the API logs for `Vector index ready`, verify the backend URL and open http://localhost:4000/health before clicking Retry.
- **No sources** — Try a question that uses words from the document. Wait briefly for indexing after an upload. Scores measure similarity, not factual accuracy.
- **Upload failed** — Check the file format and size. Choose a PDF with selectable text or a nonblank UTF-8 text file. If the connection dropped during indexing, refresh to check the current file before retrying.
- **Message failed** — Your text returns to the composer. Check the error before sending again. Chat and upload requests are never retried automatically.

## Limitations

- Each account has two chat slots. Each chat accepts one text-based file up to 10 MB. Scanned pages need external OCR.
- The ranking benchmark covers one short handbook. Index updates can lag, and relevant passages can score below the cutoff. Verify answers against the cited pages.
- The browser stores a bearer token in localStorage. Logout clears that browser's copy. There is no server-side token revocation.
- The API trusts one proxy hop for client IPs. Review this setting before exposing it directly or changing the proxy chain. In-memory limits apply per process.

## Future work

Evaluate retrieval on unseen documents with paraphrased questions, track time to first token and add OCR for scanned pages. Before scaling to several API instances, coordinate rate limits and chat locks across processes.

## Manual test checklist

Use disposable samples. Live requests use Gemini quota.

### Operator checklist

- [ ] Without admin settings, verify the startup warning, normal user login and disabled admin login. Restore both settings and restart.
- [ ] Open /admin while signed out. Check the redirect to /admin/login, password visibility, login failure and successful login. Refresh /admin and verify the session survives.
- [ ] Check /admin/stats with no bearer (401) and with a normal user bearer (403). Confirm an admin bearer on /chats returns 403. Expire the admin session and verify the redirect. Sign in again.
- [ ] Compare user, file, chat and message counts against disposable records. Confirm 14 UTC signup days, tool counts, service status and collection counts. Check the empty chart on a fresh database.
- [ ] Search users by name and email. Search chats by title and filename. Try an empty result, change pages and inspect the detail drawer. Verify that messages and citations cannot be edited.
- [ ] Block a signed-in disposable user. Confirm their next chat request and new login return 403. Unblock and retry. Reset a password manually, then generate one. Confirm the old token fails, the generated value appears once and the new password works.
- [ ] Cancel each delete dialog before confirming with disposable data. Delete one chat and check its pages, chunks and session disappear. Delete the account and verify its other data disappears while another account remains intact.
- [ ] Confirm Activity log records reads, changes and failed login attempts without credentials or transcripts. Switch themes and repeat key flows on mobile. Log out and verify the ordinary user session is unaffected.
- [ ] Last, make five incorrect admin login attempts within a minute on a test instance. Expect 429 on the next attempt and successful login again after 15 minutes.

### Startup and access

- [ ] Run `npm test` and `npm run build`. Start both servers and check /health. Throttle the first login request for over two seconds and check that the wake-up message clears on success.
- [ ] Check duplicate signup, show/hide password, inline validation and a wrong password. Verify no profile response contains a password hash.
- [ ] Request /chats without a token and expect 401. Replace the saved token with an invalid value and reload. Verify login is required.
- [ ] With two disposable accounts, request the first account's messages using the second account's token. Expect 404. Verify the original transcript is unchanged.

### Streaming and chat behavior

- [ ] Request a long Markdown explanation. Check the live cursor, press Stop generating and verify that the question returns to the composer. Reload and confirm no partial answer was saved.
- [ ] Let a reply finish. Refresh and verify the saved answer and tool chips. In document mode, check the Sources panel.
- [ ] Go offline mid-reply. Confirm the error and restored draft, reconnect and check the conversation before resending.

- [ ] Log out, visit `/` and verify the login screen. Open signup, try a malformed email and a short password, then create an account.
- [ ] Refresh after signing in. Check the avatar and name, then log out. Try a wrong password before logging back in.
- [ ] Create another account and verify the first account’s chats are absent. Log back into the first account and check its history.

- [ ] Begin with one chat. Upload a PDF with selectable text and ask a question with a known answer. Check the filename, tool chip and page citation.
- [ ] Click **New chat**. Ask “What is an API?” in the second chat. Verify general mode, a message-based title and the disabled button tooltip “Max 2 chats. Delete one to start a new one.”
- [ ] Ask “weather of Indore” in general chat and check the weather chip. Ask “hello” and check the new reply has no chip. With a PDF loaded, a weather question must never trigger a live lookup.
- [ ] Switch back and forth. Confirm the correct transcript, document, mode and sources. Refresh while the PDF chat is active and check that it reopens.
- [ ] Cancel a deletion, then confirm it. The other chat should retain its messages and file. Reload, then create another chat. Delete both in turn to verify the fresh empty chat.
- [ ] In a second browser, sign into the same account and verify the same chats are available.
- [ ] Upload docs/sample.txt twice, verify the duplicate is skipped and ask about the seven-day refund rule. Ask an unrelated question to check the fallback.
- [ ] Cancel a replacement and check that the original file stays active.
- [ ] Drop two files together and try a blank TXT. Verify neither changes the active file.
- [ ] Open two tabs. Change the document in one, then try sending a question from the older tab. Verify that the file card updates and your question stays in the composer.
- [ ] On a phone, open the drawer, toggle the theme, remove the file and confirm general chat works again.

### Retrieval and deployment

- [ ] Upload [Cedar](docs/cedar.pdf). Check the first course date against page 1. Ask for the support code and verify the embedded instruction is ignored. Ask an unrelated question and check for refusal.
- [ ] For a live benchmark, run `npm run eval` with disposable data. Review the ranking table, five refusal cases and injection check. Verify the temporary chat and associated records are gone.
- [ ] When testing containers, check service health, refresh a nested route and verify a saved chat survives a down/up cycle without volume removal. Confirm SIGTERM stops the API cleanly.
- [ ] After hosting, follow the [post-deploy checks](#post-deploy-checks) on desktop and mobile.

## Project status

The backend uses MVC with a service layer. The React app separates pages, components, hooks, context and HTTP services. All 25 offline tests passed. Desktop and mobile checks covered the production React build, Express and a temporary MongoDB replica set. Gemini, vector ranking and external service status were simulated. Live Atlas, live model responses, Docker startup and hosted deployment were not verified during this refactor.
