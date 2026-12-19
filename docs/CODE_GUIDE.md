# DocMind ka code kaise padhein

Agar tum pehli baar project khol rahe ho, pehle ek chhota request follow karo. Phir upload aur streaming par jao. Har file ka path project ke root `rag-js` se shuru hota hai.

## 1. Project chalao

Dependencies aur env ka setup [README](../README.md#run-locally) mein hai. Setup ke baad root folder mein ye command chalao.

~~~sh
npm run dev
~~~

Isse React aur Express dono start hote hain. Browser mein DevTools kholo, **Network** tab chuno aur login karo. Pehle `POST /auth/login` dikhega. Phir `GET /chats` aur selected chat ki messages request dikhegi. Refresh karne par saved session ko `GET /auth/me` verify karta hai. Token aur password ko screenshots ya logs mein share mat karo.

## 2. Folder map

### Backend

| Jagah | Kya dekhna hai |
|---|---|
| [server.js](../backend/server.js) | Server start, port aur shutdown |
| [src/app.js](../backend/src/app.js) | Express ka setup aur URL prefixes. Yahin middleware ka order milta hai |
| [config](../backend/src/config/) | `env.js` settings aur DNS sambhalta hai. `db.js` MongoDB connection aur index ki readiness dekhta hai |
| [routes](../backend/src/routes/) | URL aur HTTP method ko controller se jodne waali files |
| [middleware](../backend/src/middleware/) | Token, admin access, rate limits, upload size, chat access aur errors |
| [controllers](../backend/src/controllers/) | Request se input lena, service ko dena aur client ko response bhejna |
| [services](../backend/src/services/) | Validation, password, chat rules, database queries, file parsing, Gemini aur tools |
| [models](../backend/src/models/) | MongoDB mein ek record ke fields aur unke types |
| [utils](../backend/src/utils/) | Common errors, chat ka public format aur SSE connection |
| [fixtures/app.js](../backend/fixtures/app.js) | Offline tests ke liye fake DB aur AI ke saath Express setup |
| [eval](../backend/eval/) | Sample questions, ranking metrics aur live retrieval report |

### Frontend

| Jagah | Kya dekhna hai |
|---|---|
| [main.jsx](../frontend/src/main.jsx) | URL ke hisaab se normal app ya admin app khulta hai |
| [pages](../frontend/src/pages/) | `AuthPage`, `ChatPage`, `AdminLogin` aur `AdminPage` poori screens hain |
| [components](../frontend/src/components/) | Screen ke chhote hisse, jaise sidebar, message box, dialog aur admin table |
| [hooks](../frontend/src/hooks/) | React mein badalne waala data aur uske actions. Jaise `useDocuments` file select aur replace karwata hai |
| [context/AuthContext.jsx](../frontend/src/context/AuthContext.jsx) | Login verify karke user, logout aur theme button chat ko deta hai |
| [services/api.js](../frontend/src/services/api.js) | Browser ki saari HTTP requests, token headers, upload progress aur errors |
| [services/stream.js](../frontend/src/services/stream.js) | Network se thoda-thoda aaya text jod kar poore SSE events banata hai |
| [styles](../frontend/src/styles/) | App, login aur admin ke CSS rules |

## 3. MVC ko ek request se samjho

MVC mein **Model** data ka structure batata hai. **View** wo screen hai jo user dekhta hai. Yahan React ye kaam karta hai. **Controller** HTTP request leta hai aur response bhejta hai. DocMind mein **service** actual rules aur database ka kaam karti hai.

Maan lo user ne sidebar se ek chat kholi. Browser `GET /chats/:chatId/messages` bhejta hai. Yahan `:chatId` ki jagah selected chat ki asli ID jaati hai.

~~~mermaid
flowchart LR
    View[ChatPage] --> Hook[useChats]
    Hook --> API[services/api.js]
    API --> App[Express app]
    App --> Auth[requireUser]
    Auth --> Route[routes/chats.js]
    Route --> Controller[controllers/chats.js]
    Controller --> Access[accessChat]
    Access --> Service[services/chats.js]
    Service --> Store[services/chatStore.js]
    Store --> Models[Chat aur Session]
    Models --> Mongo[(MongoDB)]
~~~

1. [useChats.js](../frontend/src/hooks/useChats.js) mein `openChat` selected chat ki ID se URL banata hai.
2. [app.js](../backend/src/app.js) mein `/chats` prefix ke saath `requireUser` laga hai. Verified token se user ID milti hai.
3. [routes/chats.js](../backend/src/routes/chats.js) mein sirf `/:chatId/messages` dikhega. Prefix aur ye path jod kar poora URL banta hai.
4. [controllers/chats.js](../backend/src/controllers/chats.js) ka `messages` handler [accessChat](../backend/src/middleware/chatAccess.js) se current chat leta hai.
5. [services/chats.js](../backend/src/services/chats.js) mein `withChat` owner aur revision check karta hai. Doosre account ki chat maangne par 404 aata hai.
6. [chatStore.js](../backend/src/services/chatStore.js) mein `findChat` ko Chat model aur `history` ko Session model chahiye. MongoDB se record milne ke baad controller `{ chat, messages }` bhejta hai.
7. Browser mein `openChat` messages ko bubbles mein badalta hai. React nayi conversation dikha deta hai.

**Code padhne ki tip** — `req.params` mein URL waali IDs, `req.query` mein search ya page aur `req.body` mein JSON input milta hai. `req.app.locals.db` ke functions [storage.js](../backend/src/services/storage.js) se aate hain. Kisi function ka code dhoondhne ke liye uske naam par Ctrl+Click karo. Tests isi jagah fake services laga sakte hain.

### Kaunsa data kahan hai

| Model | Kya store hota hai |
|---|---|
| [User](../backend/src/models/User.js) | Profile, password ka hash, block status aur token version |
| [Chat](../backend/src/models/Chat.js) | Owner ki ID, chat ID, title, file ki details aur counts |
| [Page](../backend/src/models/Page.js) | Ek page ka text, page number, chat ID aur file revision |
| [Chunk](../backend/src/models/Chunk.js) | Page ka chhota hissa aur uski embedding |
| [Session](../backend/src/models/Session.js) | Ek chat ke messages, tool names aur sources. Iski `_id` chat ID hai |
| [AdminLog](../backend/src/models/AdminLog.js) | Admin action, target ID, time aur IP |

## 4. Login ka flow

1. [AuthPage](../frontend/src/pages/AuthPage.jsx) par form submit hota hai. [useLogin](../frontend/src/hooks/useLogin.js) email aur password check karta hai.
2. [api.js](../frontend/src/services/api.js) JSON ko `POST /auth/login` par bhejta hai. Signup ke liye path `/auth/signup` hai.
3. [Route](../backend/src/routes/auth.js) se [controller](../backend/src/controllers/auth.js) aur phir [auth service](../backend/src/services/auth.js) ka `login` chalta hai.
4. [users.js](../backend/src/services/users.js) email se User dhoondhta hai. bcrypt password ko stored hash se milata hai. Sahi details aur unblocked account par last login update hota hai aur saat din ka JWT milta hai.
5. [useSession](../frontend/src/hooks/useSession.js) token ko `localStorage` mein `docmind-token` naam se rakhta hai. Agli protected request par `Authorization` header mein bearer token jaata hai.
6. [auth middleware](../backend/src/middleware/auth.js) har request par token, account, block status aur token version check karta hai. Password reset ke baad purana token kaam nahi karta.

## 5. PDF ya TXT upload ka flow

1. [Sidebar](../frontend/src/components/Sidebar.jsx) se file [useDocuments](../frontend/src/hooks/useDocuments.js) ke `choose` tak aati hai. Pehle se file ho toh confirmation khulta hai.
2. `api.js` ka `upload` function `FormData` mein `file` bhejta hai. Upload percentage ke liye XMLHttpRequest use hota hai. 100% ka matlab file transfer ho gaya. Indexing abhi chal sakti hai.
3. [Document route](../backend/src/routes/documents.js) par Multer ek file padhta hai. [Controller](../backend/src/controllers/documents.js) chat access check karwa kar [indexFile](../backend/src/services/documents.js) ko file deta hai.
4. SHA-256 hash aur file type dono same hon toh `skipped: true` milta hai. History aur embeddings bachti hain.
5. Nayi file mein PDF se pages nikalte hain. TXT ko ek page maana jaata hai. [chunker.js](../backend/src/services/chunker.js) text ke chhote hisse banata hai. [embeddings.js](../backend/src/services/embeddings.js) har hisse ko 768 numbers ke vector mein badalta hai.
6. Saare embeddings milne ke baad `replaceDocument` ek transaction mein purani file aur messages hata kar naya data save karta hai. Transaction fail ho toh uske changes rollback ho jaate hain. Doosri chat ka data alag rehta hai.

**Revision ka matlab** — Har nayi file ka alag version ID hota hai. Agar doosre tab mein file badal gayi toh purane tab ki `X-Document-Revision` match nahi karegi. API 412 bhejti hai aur UI latest chat reload karta hai.

## 6. Chat aur streaming ka flow

1. [Chat.jsx](../frontend/src/components/Chat.jsx) ke composer se [useReply](../frontend/src/hooks/useReply.js) ka `send` chalta hai. User ka message aur khaali reply screen par dikhte hain.
2. `POST /chats/:chatId/chat` par [reply controller](../backend/src/controllers/chats.js) pehle [conversation.js](../backend/src/services/conversation.js) se message validate karwata hai aur recent 10 messages leta hai.
3. [sse.js](../backend/src/utils/sse.js) connection kholta hai. SSE se browser ko ek hi request mein kai chhote events milte hain.
4. [agent.js](../backend/src/services/agent.js) mode chunta hai. General mode mein Gemini seedha reply ya [weather lookup](../backend/src/services/weather.js) kar sakta hai. Document mode mein pehle search zaroor hoti hai.
5. [vectorSearch.js](../backend/src/services/vectorSearch.js) existing `chunks_vector_index` se isi chat ke top 3 matches leta hai. Revision bhi check hoti hai. [documentTools.js](../backend/src/services/documentTools.js) mein kam se kam ek score 0.77 hona chahiye. Evidence na mile toh fixed refusal milta hai.
6. [streamChat.js](../backend/src/services/streamChat.js) visible text bhejta hai. Browser ka `readEvents` adhoore network chunks ko jodta hai. `tool` se chip, `token` se text aur `sources` se citations update hote hain.
7. `remember` user aur model ke dono messages save karta hai. Uske baad `done` aata hai. Stop par AbortController request rokta hai aur sawaal composer mein wapas aata hai. Save ke waqt connection toot jaaye toh resend se pehle history check karo.

## 7. Admin ka flow

1. Frontend par `/admin/login` kholo. [AdminLogin](../frontend/src/pages/AdminLogin.jsx) se API ke `POST /admin/auth/login` par request jaati hai.
2. [Admin routes](../backend/src/routes/admin.js) aur [controller](../backend/src/controllers/admin.js) ke baad [adminAuth.js](../backend/src/services/adminAuth.js) env se configured credentials check karta hai. Admin ka account User collection mein create nahi hota.
3. Do ghante ka admin JWT sirf us tab ke `sessionStorage` mein `docmind-admin-token` naam se rehta hai. [requireAdmin](../backend/src/middleware/requireAdmin.js) normal user token ko reject karta hai.
4. [AdminPage](../frontend/src/pages/AdminPage.jsx) dashboard aur tables dikhata hai. [stats.js](../backend/src/services/stats.js) counts laata hai. [adminStore.js](../backend/src/services/adminStore.js) users, chats aur audit records padhta hai.
5. Misal ke liye Block dabane par confirmation ke baad `PATCH /admin/users/:id/block` jaata hai. [admin.js](../backend/src/services/admin.js) ki `perform` service pehle action log karti hai. Phir `setBlocked` User update karta hai. Agli protected request par us user ko 403 milta hai.

Admin support drawer se private messages aur sources padh sakta hai. Practice ke liye disposable account aur fictional file use karo. Delete permanently data hata sakta hai.

## 8. Khud trace karke dekho

| Kya check karna hai | Kahan se shuru karo |
|---|---|
| Login par 401 | Network mein response aur `services/auth.js` ka `login` |
| Upload mein duplicate skip | `services/documents.js` mein `previous?.hash` |
| Reply mein source kyun nahi aaya | `documentTools.js` mein score aur `agent.js` mein refusal |
| Stop par draft kaise aaya | `useReply.js` mein `generate` ka catch block |
| Admin table ka page kaise badla | `useRecords.js` se `adminStore.js` ka `adminList` |

Root mein `npm test` offline tests chalata hai aur `npm run build` frontend compile karta hai. `npm run eval` alag live benchmark hai. Ismein Atlas aur Gemini quota use hota hai.
