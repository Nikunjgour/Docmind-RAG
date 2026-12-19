// server ke HTTP aur service tests bina real APIs ke chalao.
﻿import test from "node:test";
import jwt from "jsonwebtoken";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { parse } from "dotenv";
import assert from "node:assert/strict";
import { ensureVectorIndex } from "./src/services/vectorSearch.js";
import { testApp } from "./fixtures/app.js";
import { readEvents } from "../frontend/src/services/stream.js";
import { chat, fallback } from "./src/services/agent.js";
import { streamChat } from "./src/services/streamChat.js";
import { getWeather } from "./src/services/weather.js";
import { makeChunks } from "./src/services/chunker.js";

// Test ki settings example file se lo. Local secret ya API par depend mat karo.
const settings = parse(readFileSync(new URL("./.env.example", import.meta.url)));
const testSecret = randomBytes(48).toString("hex");
const origin = settings.FRONTEND_URL.split(",")[0];
process.env.FRONTEND_URL = settings.FRONTEND_URL;
process.env.GEOCODING_URL = settings.GEOCODING_URL;
process.env.FORECAST_URL = settings.FORECAST_URL;

// Mock accounts ke liye sirf test secret se chhote session banao.
function testToken(id) {
  return jwt.sign({ sub: id }, testSecret, { expiresIn: "10m" });
}

// Overlap aur chunk size check karo.
test("sentence chunks overlap and bound long unbroken text", () => {
  const first = "word ".repeat(70) + "end.";
  const chunks = makeChunks(first + " " + "next ".repeat(80));
  assert.equal(chunks[0], first);
  assert.ok(chunks[1].includes("end."));
  assert.deepEqual(makeChunks("x".repeat(1010)).map(s => s.length), [500, 500, 210]);
});

// Fake Gemini tool call ka response banao.
function call(name, args = {}) {
  const fn = { name, args };
  return { functionCalls: [fn], candidates: [{ content: { role: "model", parts: [{ functionCall: fn }] } }] };
}
const search = call("search_document", { query: "refund" });

// Open-Meteo ke mock response ko verify karo.
test("weather maps Open-Meteo data with one shared timeout and preserves zeros", async () => {
  const requests = [];
  const result = await getWeather("Indore", async (url, { signal }) => {
    requests.push({ url, signal });
    if (requests.length === 1) return Response.json({
      results: [{ name: "Indore", country: "India", latitude: 22.72, longitude: 75.86 }],
    });
    return Response.json({
      current: { temperature_2m: 21, apparent_temperature: 20, relative_humidity_2m: 60,
        wind_speed_10m: 8, weather_code: 0 },
      daily: { temperature_2m_min: [14, 15], temperature_2m_max: [25, 26], precipitation_probability_max: [0, 30] },
    });
  });
  assert.equal(requests[0].url.searchParams.get("name"), "Indore");
  assert.equal(requests[1].url.searchParams.get("latitude"), "22.72");
  assert.equal(requests[1].url.searchParams.get("timezone"), "auto");
  assert.ok(requests[0].signal instanceof AbortSignal);
  assert.equal(requests[0].signal, requests[1].signal);
  assert.deepEqual(result, { city: "Indore", country: "India", temperatureC: 21, feelsLikeC: 20,
    humidityPercent: 60, windKmh: 8, todayMinC: 14, todayMaxC: 25, rainChancePercent: 0, description: "Clear" });
});

// Weather failure ka message check karo.
test("weather failures are explained to Gemini without another lookup", async () => {
  const missing = await getWeather("unknown", async () => Response.json({}));
  assert.match(missing.error, /City not found/);
  assert.match((await getWeather("Indore", async () => Response.error())).error, /unavailable/);
  const timeout = await getWeather("Indore", async () => { throw new DOMException("", "TimeoutError"); });
  assert.match(timeout.error, /5 seconds/);
  const result = await chat([], "weather of unknown", null, async ({ contents, config }) => {
    if (contents.length === 1) return call("get_weather", { city: "unknown" });
    assert.equal(config.tools, undefined);
    assert.deepEqual(contents.at(-1).parts[0].functionResponse.response, missing);
    return { text: missing.error };
  }, async () => missing);
  assert.equal(result.answer, missing.error);
  assert.deepEqual(result.toolsUsed, ["get_weather"]);
});

// General chat ke teen turns ki limit check karo.
test("general chat offers only weather and stops at three turns", async () => {
  let turns = 0;
  const result = await chat([], "weather of Indore", null, async ({ config }) => {
    turns++;
    if (turns === 3) assert.equal(config.tools, undefined);
    else assert.deepEqual(config.tools[0].functionDeclarations.map(tool => tool.name), ["get_weather"]);
    return call("get_weather", { city: "Indore" });
  }, async () => ({ temperatureC: 20 }));
  assert.equal(turns, 3);
  assert.equal(result.toolsUsed.length, 2);
});

// Greeting aur PDF chat mein weather band rakho.
test("hello stays plain and document chat cannot use weather", async () => {
  const noLookup = () => assert.fail("unexpected weather request");
  const hello = await chat([], "hello", null, async () => ({ text: "Hi!" }), noLookup);
  assert.deepEqual(hello.toolsUsed, []);
  const doc = await chat([], "weather of Indore", {}, async ({ config }) => {
    assert.ok(config.tools[0].functionDeclarations.every(tool => tool.name !== "get_weather"));
    return call("get_weather", { city: "Indore" });
  }, noLookup);
  assert.equal(doc.answer, fallback);
  assert.deepEqual(doc.toolsUsed, []);
});

// Kam score par answer rokna check karo.
test("low scores and direct answers cannot bypass retrieval", async () => {
  const tools = { search: async () => [{ score: 0.7499 }] };
  for (const response of [search, { text: "outside knowledge" }, call("get_document_overview")]) {
    const result = await chat([], "question", tools, async () => response);
    assert.equal(result.answer, fallback);
    assert.deepEqual(result.sources, []);
  }
});

// Follow-up aur page range ka test chalao.
test("follow-up keeps history, rejects oversized range and finishes within five calls", async () => {
  const hit = { page: 1, score: 0.8, content: "seven days" };
  const tools = {
    file: "rules.pdf", pageCount: 15,
    search: async query => { assert.equal(query, "refund"); return [hit]; },
    read: async (from, to) => { assert.ok(to - from < 10); return [{ page: from, text: "seven days" }]; },
  };
  const responses = [search, call("read_pages", { from: 1, to: 11 }), call("get_document_overview"),
    call("read_pages", { from: 1, to: 10 }), { text: "seven days" }];
  const result = await chat([{ role: "user", text: "refund?" }], "explain", tools, async request => {
    assert.equal(request.contents[0].parts[0].text, "refund?");
    if (responses.length === 1) assert.equal(request.config.tools, undefined);
    return responses.shift();
  });
  assert.equal(result.answer, "seven days");
  assert.deepEqual(result.sources, [hit]);
  assert.deepEqual(result.toolsUsed, ["search_document", "get_document_overview", "read_pages"]);
});

// Bina Atlas ke users, chats aur files ko memory mein rakho.
function memoryDB() {
  const users = new Map();
  const chats = new Map(), sessions = new Map(), files = new Map();
  return {
    files, sessions,
    // Signup ke liye unique email rule ka local version.
    createUser(fields) {
      if (users.has(fields.email)) throw Object.assign(new Error("Duplicate"), { code: 11000 });
      const user = { _id: crypto.randomUUID(), ...fields };
      users.set(fields.email, user);
      return user;
    },
    // Login ke liye email se record do.
    recordLogin: () => true,
    userByEmail: email => users.get(email),
    // Profile lookup mein test ke do accounts bhi allow karo.
    userById: id => [...users.values()].find(user => user._id === id)
      ?? (["first", "other"].includes(id) ? { _id: id, name: id } : null),
    listChats: userId => [...chats.values()].filter(chat => chat.userId === userId),
    // Sirf matching account ki chat return karo.
    findChat(userId, id) {
      const chat = chats.get(id);
      return chat?.userId === userId ? chat : null;
    },
    // Nayi ID par khaali chat rakho.
    createChat(userId) {
      const chat = { userId, chatId: crypto.randomUUID(), document: null, title: "New chat" };
      chats.set(chat.chatId, chat);
      return chat;
    },
    // Test chat, file aur history saath hatao.
    deleteChat({ chatId }) {
      files.delete(chatId);
      sessions.delete(chatId);
      chats.delete(chatId);
    },
    // Ek chat ki file badal kar uska transcript clear karo.
    replaceDocument(chat, document, pages, chunks) {
      sessions.delete(chat.chatId);
      if (document) files.set(chat.chatId, { pages, chunks });
      else files.delete(chat.chatId);
      return Object.assign(chat, { document, title: document?.name ?? "New chat" });
    },
    // Model ke liye das aur UI ke liye saare messages do.
    history(id, recent) {
      const history = sessions.get(id) ?? [];
      return recent ? history.slice(-10) : history;
    },
    // Test ke sawaal aur jawab chat mein jodo.
    remember(chat, title, message, { answer, ...info }) {
      const history = this.history(chat.chatId);
      history.push({ role: "user", text: message }, { role: "model", text: answer, ...info });
      sessions.set(chat.chatId, history);
      return Object.assign(chat, { title });
    },
    searchChunks: (vector, id) => files.get(id).chunks.map(({ page, content }) => ({ page, content, score: 0.9 })),
  };
}

// Local server aur memory DB se signup, login, expiry aur rate limit check karo.
test("auth validates fields, normalizes accounts, signs for seven days and limits attempts", async t => {
  const db = memoryDB();
  const server = testApp(db, {}, testSecret).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  const base = "http://" + server.address().address + ":" + server.address().port;

  // Test request ko real localhost Express handler tak bhejo. Koi external service nahi.
  async function auth(path, status, body, token) {
    const res = await fetch(base + "/auth/" + path, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    assert.equal(res.status, status);
    assert.equal(JSON.stringify(data).includes("passwordHash"), false);
    return data;
  }

  // Har run mein random test password use karo.
  const account = { name: "  Demo User ", email: " Demo@Example.org ", password: randomBytes(16).toString("hex") };
  await auth("signup", 400, { ...account, email: "invalid" });
  await auth("signup", 400, { ...account, password: "tiny" });
  const signup = await auth("signup", 201, account);
  const claims = jwt.verify(signup.token, testSecret);
  assert.equal(claims.exp - claims.iat, 7 * 86400);
  assert.equal(signup.user.email, "demo@example.org");
  assert.equal(signup.user.name, "Demo User");
  const saved = await db.userByEmail(signup.user.email);
  assert.ok(saved.passwordHash.startsWith("$2"));
  assert.equal(saved.password, undefined);
  await auth("signup", 409, { ...account, email: signup.user.email });

  // Galat email aur galat password ka response ek hi hona chahiye.
  const bad = await auth("login", 401, { ...account, password: account.password + "x" });
  assert.deepEqual(bad, { error: "Invalid email or password" });
  assert.deepEqual(await auth("login", 401, { ...account, email: "other@example.org" }), bad);
  const login = await auth("login", 200, account);
  assert.deepEqual((await auth("me", 200, null, login.token)).user, signup.user);
  await auth("me", 401, null, jwt.sign({ sub: claims.sub }, testSecret, { expiresIn: -1 }));
  await auth("me", 401, null, jwt.sign({ sub: claims.sub }, randomBytes(32), { expiresIn: "7d" }));
  await auth("me", 429, null, login.token);
});

// Test accounts ki chat ownership aur files verify karo.
test("chat lifecycle, ownership, per-chat files, messages and stale tabs", async t => {
  const db = memoryDB();
  let embeddings = 0;
  const ai = {
    getEmbedding() { embeddings++; return [1]; },
    // Mock stream se actual agent aur SSE route dono check karo.
    streamChat: (history, message, tools, options) => streamChat(history, message, tools, options,
      async function* ({ contents, config }) {
        const parts = config.toolConfig ? search.candidates[0].content.parts : [{ text: contents[0].parts[0].text }];
        yield { candidates: [{ content: { parts }, finishReason: "STOP" }] };
      }),
  };
  const server = testApp(db, ai, testSecret).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  // Test account ke signed token ke saath request bhejo aur status check karo.
  async function api(path, method = "GET", body, status = 200, account = "first", revision) {
    const headers = {};
    if (account) headers.Authorization = "Bearer " + testToken(account);
    if (revision) headers["X-Document-Revision"] = revision;
    if (body && !(body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(body);
    }
    const res = await fetch(`http://${server.address().address}:${server.address().port}${path}`, { method, body, headers });
    // Successful chat ek stream hai, baaki API responses JSON hain.
    if (res.headers.get("content-type")?.startsWith("text/event-stream")) {
      assert.equal(res.status, status);
      let answer = "";
      const events = [];
      const result = await readEvents(res.body, (name, data) => {
        events.push(name);
        if (name === "token") answer += data.text;
      });
      assert.deepEqual(events, result.mode === "document" ? ["tool", "token", "sources"] : ["token", "sources"]);
      return { ...result, answer };
    }
    const json = await res.json();
    assert.equal(res.status, status, JSON.stringify(json));
    return json;
  }
  // Text ya bytes ko multipart file bana kar test route par bhejo.
  function upload(path, name, text, status, revision) {
    const form = new FormData();
    form.append("file", new Blob([text]), name);
    return api(path + "/upload", "POST", form, status, "first", revision);
  }
  assert.equal((await api("/health")).status, "ok");
  await api("/document", "GET", undefined, 404);
  await api("/chats", "GET", undefined, 401, null);
  const [start, concurrent] = await Promise.all([api("/chats"), api("/chats")]);
  assert.deepEqual(start, concurrent);
  assert.equal(start.length, 1);
  assert.equal(start[0].title, "New chat");
  const a = "/chats/" + start[0].chatId;
  const second = await api("/chats", "POST", undefined, 201);
  const b = "/chats/" + second.chatId;
  await api("/chats", "POST", undefined, 409);
  const other = await api("/chats", "GET", undefined, 200, "other");
  assert.equal(other.length, 1);
  assert.notEqual(other[0].chatId, start[0].chatId);
  for (const [path, method] of [["/messages","GET"],["/chat","POST"],["/upload","POST"],["/document","DELETE"],["","DELETE"]])
    await api(a + path, method, undefined, 404, "other");

  const send = (path, message) => api(path + "/chat", "POST", { message });
  const long = "A very long opening statement for testing a chat";
  assert.equal((await send(b, long)).chat.title, long.slice(0,30));
  assert.equal((await send(b, "more")).answer, long);
  await api(b + "/chat", "POST", { message: "" }, 400);
  await upload(a, "bad.exe", "bad", 400);
  await upload(a, "bad.pdf", "bad", 400);
  await upload(a, "large.txt", new Uint8Array(10485761), 413);
  const first = await upload(a, "one.txt", "refund");
  assert.equal(first.chat.title, "one.txt");
  assert.equal(first.chat.document.hash, undefined);
  await upload(a, "blank.txt", "  \n ", 400);
  assert.equal((await upload(a, "again.txt", "refund")).skipped, true);
  assert.equal(embeddings, 1);
  assert.equal((await send(a, "refund")).mode, "document");
  const saved = await api(a + "/messages");
  assert.equal(saved.messages[1].sources[0].content, "refund");
  assert.equal(db.files.get(start[0].chatId).pages[0].chatId, start[0].chatId);
  assert.equal(db.files.get(start[0].chatId).chunks[0].chatId, start[0].chatId);
  await upload(a, "two.txt", "new content");
  await api(a + "/document", "DELETE", undefined, 412, "first", first.chat.document.revision);
  assert.deepEqual((await api(a + "/messages")).messages, []);
  assert.equal((await api(b + "/messages")).messages.length, 4);
  assert.equal((await send(b, "hello")).mode, "general");
  await api(a + "/document", "DELETE");
  assert.equal((await send(a, "hello")).mode, "general");
  await upload(a, "three.txt", "again");
  await send(a, "refund");
  assert.equal((await api(a, "DELETE"))[0].chatId, second.chatId);
  assert.equal(db.files.has(start[0].chatId), false);
  assert.equal(db.sessions.has(start[0].chatId), false);
  assert.equal((await api(b + "/messages")).messages.length, 6);
  const fresh = await api(b, "DELETE");
  assert.equal(fresh.length, 1);
  assert.notEqual(fresh[0].chatId, second.chatId);
  assert.equal(fresh[0].title, "New chat");
});

// Mock vector index ko update aur wait karke dekho.
test("startup rebuilds only an outdated named vector index and waits for readiness", async () => {
  let index = { latestDefinition: { fields: [] }, queryable: true };
  let drops = 0, creates = 0, polls = 0;
  const collection = {
    // Index ka current test status do.
    listSearchIndexes(name) {
      assert.equal(name, "chunks_vector_index");
      return { toArray: async () => index ? [index] : [] };
    },
    // Sirf test index ko hatane ki ginti rakho.
    async dropSearchIndex(name) {
      assert.equal(name, "chunks_vector_index");
      drops++;
      index = null;
    },
    // Expected fields milne par fake build shuru karo.
    async createSearchIndex({ name, definition }) {
      assert.equal(name, "chunks_vector_index");
      creates++;
      assert.deepEqual(definition.fields, [
        { type: "vector", path: "embedding", numDimensions: 768, similarity: "cosine" },
        { type: "filter", path: "chatId" },
      ]);
      index = { latestDefinition: definition, queryable: false };
    },
  };
  await ensureVectorIndex(collection, async () => { polls++; index.queryable = true; });
  await ensureVectorIndex(collection);
  assert.deepEqual([drops, creates, polls], [1,1,1]);
});

// Browser origin ki allowlist check karo.
test("local browser origins work and unrelated websites cannot modify the document", async t => {
  let writes = 0;
  const server = testApp({ replaceDocument: () => writes++ }, {}, testSecret).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  const url = `http://${server.address().address}:${server.address().port}/health`;

  const res = await fetch(url, { headers: { origin } });
  assert.equal(res.headers.get("access-control-allow-origin"), origin);
  // Deploy mein Helmet headers aur JWT preflight dono zaroori hain.
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.has("x-powered-by"), false);
  const preflight = await fetch(url.replace("/health", "/chats"), {
    method: "OPTIONS", headers: { origin, "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "Authorization,Content-Type,X-Document-Revision" },
  });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get("access-control-allow-headers"), /authorization/i);
  const denied = await fetch(url.replace("/health", "/chats/test"), { method: "DELETE", headers: { origin: origin.replace("localhost","unlisted.invalid") } });
  assert.equal(denied.status, 403);
  assert.equal(writes, 0);
});

// Document tool ki paanch turns wali limit check karo.
test("document mode stops after five model turns even if calls keep coming", async () => {
  let turns = 0;
  const tools = { search: async () => [{ page: 2, content: "refund", score: 0.77 }] };
  const result = await chat([], "refund?", tools, async () => {
    turns++;
    return search;
  });
  assert.equal(turns, 5);
  assert.equal(result.answer, fallback);
  assert.deepEqual(result.sources, []);
});

// Upload cancel karne ke baad embedding count check karo.
test("disconnect during embedding stops further calls and preserves the active document", async t => {
  const { promise: started, resolve: signalStart } = Promise.withResolvers();
  const { promise: release, resolve: resume } = Promise.withResolvers();
  let calls = 0, writes = 0;
  const db = { ...memoryDB(), findChat: () => ({ chatId: "test", document: null }), replaceDocument: () => writes++ };
  const ai = { async getEmbedding() { calls++; signalStart(); await release; return [1]; } };
  const app = testApp(db, ai, testSecret);
  const { promise: closed, resolve: signalClose } = Promise.withResolvers();
  const server = app.listen(0, "127.0.0.1");
  server.prependOnceListener("request", (req, res) => res.once("close", signalClose));
  t.after(() => { resume(); server.close(); server.closeAllConnections(); });
  await new Promise(resolve => server.once("listening", resolve));
  const form = new FormData();
  form.append("file", new Blob(["word ".repeat(300)]), "large.txt");
  // Upload ke beech connection tod kar quota guard check karo.
  const controller = new AbortController();
  const pending = fetch(`http://${server.address().address}:${server.address().port}/chats/test/upload`,
    { method: "POST", headers: { Authorization: "Bearer " + testToken("first") }, body: form, signal: controller.signal });
  await started;
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  await closed;
  resume();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 1);
  assert.equal(writes, 0);
});

// Gemini ke chunks mein tool signature bachna chahiye, private thought UI mein nahi jana chahiye.
test("stream forwards live text only after document retrieval", async () => {
  const events = [];
  const options = { signal: new AbortController().signal, emit: (name, data) => events.push([name, data]) };
  const tools = { search: async () => {
    assert.deepEqual(events, [["tool", { name: "search_document" }]]);
    return [{ score: 0.9, page: 1, content: "seven days" }];
  }};
  // Pehle tool aur phir do text chunks ki nakal karo.
  async function* generate({ config, contents }) {
    if (config.toolConfig) {
      yield { candidates: [{ content: { parts: [{ thoughtSignature: "sig", functionCall: search.functionCalls[0] }] }, finishReason: "STOP" }] };
      return;
    }
    assert.equal(contents.at(-2).parts[0].thoughtSignature, "sig");
    yield { candidates: [{ content: { parts: [{ thought: true, text: "hidden" }, { text: "Seven " }] } }] };
    assert.deepEqual(events.at(-1), ["token", { text: "Seven " }]);
    yield { candidates: [{ content: { parts: [{ text: "days." }] }, finishReason: "STOP" }] };
  }
  const result = await streamChat([], "refund?", tools, options, generate);
  assert.equal(result.answer, "Seven days.");
  assert.equal(events.length, 3);
  assert.equal(events.at(-1)[1].text, "days.");
  events.length = 0;
  const refused = await streamChat([], "unknown", { search: async () => [] }, options, generate);
  assert.equal(refused.answer, fallback);
  assert.deepEqual(events.at(-1), ["token", { text: fallback }]);
});

// Adhoore model stream ko complete reply mat maano.
test("missing Gemini finish marker fails the turn", async () => {
  await assert.rejects(streamChat([], "hello", null, { signal: new AbortController().signal, emit() {} },
    async function* () { yield { candidates: [{ content: { parts: [{ text: "partial" }] } }] }; }),
    /Incomplete Gemini turn/);
});

// Har byte alag bhejkar Unicode, heartbeat aur beech mein toote event ko test karo.
test("SSE parser handles split UTF-8, error events and missing done", async () => {
  // Text ko ek-ek UTF-8 byte ki stream mein badlo.
  function bytes(text) {
    return new ReadableStream({ start(controller) {
      for (const byte of new TextEncoder().encode(text)) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    } });
  }
  const frame = ': ping\n\nevent: token\ndata: {"text":"नमस्ते 🌞"}\n\n';
  const done = await readEvents(bytes(frame + 'event: done\r\ndata: {"mode":"general"}\r\n\r\n'),
    (name, data) => assert.equal(data.text, "नमस्ते 🌞"));
  assert.equal(done.mode, "general");
  await assert.rejects(readEvents(bytes(frame), () => {}), /Connection lost/);
  await assert.rejects(readEvents(bytes('event: error\ndata: {"error":"quota"}\n\n'), () => {}), /quota/);
});

// HTTP connection band hone par model rukna chahiye aur DB mein kuch save nahi hona chahiye.
test("stream failure and client cancellation leave history unchanged", { timeout: 5000 }, async t => {
  const db = memoryDB();
  const chat = db.createChat("first");
  const aborted = Promise.withResolvers();
  const ai = { async streamChat(history, message, tools, { signal, emit }) {
    emit("token", { text: "partial" });
    if (message === "fail") throw new Error("internal details");
    await new Promise(resolve => signal.addEventListener("abort", resolve, { once: true }));
    aborted.resolve();
    return { answer: "partial" };
  }};
  const server = testApp(db, ai, testSecret).listen(0, "127.0.0.1");
  t.after(() => { server.close(); server.closeAllConnections(); });
  await new Promise(resolve => server.once("listening", resolve));
  // Local endpoint ko login wala token dekar request bhejo.
  const send = (message, signal) => fetch(`http://${server.address().address}:${server.address().port}/chats/${chat.chatId}/chat`, {
    method: "POST", signal, headers: { Authorization: "Bearer " + testToken("first"), "Content-Type": "application/json" },
    body: JSON.stringify({ message }),
  });
  const failed = await send("fail");
  await assert.rejects(readEvents(failed.body, () => {}), /interrupted/);
  const controller = new AbortController();
  const response = await send("stop", controller.signal);
  await response.body.getReader().read();
  controller.abort();
  await aborted.promise;
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(db.history(chat.chatId), []);
});
