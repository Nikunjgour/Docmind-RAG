import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./server.js";
import { chat, fallback } from "./ai.js";
import { getWeather } from "./weather.js";
import { makeChunks } from "./chunker.js";

test("sentence chunks overlap and bound long unbroken text", () => {
  const first = "word ".repeat(70) + "end.";
  const chunks = makeChunks(first + " " + "next ".repeat(80));
  assert.equal(chunks[0], first);
  assert.ok(chunks[1].includes("end."));
  assert.deepEqual(makeChunks("x".repeat(1010)).map(s => s.length), [500, 500, 210]);
});

function call(name, args = {}) {
  const fn = { name, args };
  return { functionCalls: [fn], candidates: [{ content: { role: "model", parts: [{ functionCall: fn }] } }] };
}
const search = call("search_document", { query: "refund" });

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

test("low scores and direct answers cannot bypass retrieval", async () => {
  const tools = { search: async () => [{ score: 0.7499 }] };
  for (const response of [search, { text: "outside knowledge" }, call("get_document_overview")]) {
    const result = await chat([], "question", tools, async () => response);
    assert.equal(result.answer, fallback);
    assert.deepEqual(result.sources, []);
  }
});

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

test("HTTP modes, memory, validation, duplicate skip, replacement and removal", async t => {
  let doc = null, stored = [], embeddings = 0;
  const sessions = new Map();
  const db = {
    current: () => doc,
    replaceDocument(info, pages, chunks) { doc = info ?? null; stored = chunks; sessions.clear(); },
    history: id => sessions.get(id) ?? [],
    remember: (id, revision, message) => sessions.set(id, [{ role: "user", text: message }]),
    clearHistory: id => sessions.delete(id),
    searchChunks: () => stored.map(({ page, content }) => ({ page, content, score: 0.9 })),
  };
  const ai = {
    getEmbedding() { embeddings++; return [1]; },
    chat: (history, message, tools) => chat(history, message, tools, async ({ contents, config }) =>
      config?.toolConfig ? search : { text: contents[0].parts[0].text }),
  };
  const server = createApp(db, ai).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  async function api(path, body, status = 200, revision) {
    const options = body === null ? { method: "DELETE" } : body instanceof FormData ?
      { method: "POST", body } : body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {};
    if (revision) options.headers = { ...options.headers, "X-Document-Revision": revision };
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, options);
    const json = await res.json();
    assert.equal(res.status, status, JSON.stringify(json));
    return json;
  }
  function upload(name, text, status) {
    const form = new FormData();
    form.append("file", new Blob([text]), name);
    return api("/upload", form, status);
  }
  assert.equal((await api("/health")).status, "ok");
  assert.equal(await api("/document"), null);
  await api("/chat", { message: "hello" }, 400);
  const send = message => api("/chat", { sessionId: "s", message });
  assert.equal((await send("hello")).mode, "general");
  assert.equal((await send("more")).answer, "hello");
  await api("/chat/s", null);
  assert.equal((await send("new")).answer, "new");
  await upload("bad.exe", "bad", 400);
  await upload("bad.pdf", "bad", 400);
  await upload("large.txt", new Uint8Array(10485761), 413);
  const first = await upload("one.txt", "refund");
  assert.ok(first.revision);
  await api("/chat", { sessionId: "s", message: "stale" }, 412, "general");
  const blank = await upload("blank.txt", "  \n ", 400);
  assert.match(blank.error, /blank/);
  assert.equal((await api("/document")).file, "one.txt");
  assert.equal((await upload("again.txt", "refund")).skipped, true);
  assert.equal(embeddings, 1);
  assert.equal((await send("refund")).mode, "document");
  const second = await upload("two.txt", "second");
  assert.notEqual(second.revision, first.revision);
  const stale = await api("/document", null, 412, first.revision);
  assert.equal(stale.document.revision, second.revision);
  const form = new FormData();
  form.append("file", new Blob(["third"]), "three.txt");
  const before = embeddings;
  await api("/upload", form, 412, first.revision);
  assert.equal(embeddings, before);
  assert.equal((await api("/document")).file, "two.txt");
  assert.equal((await api("/search?question=test"))[0].content, "second");
  assert.equal((await api("/ask", { question: "refund" })).sources[0].page, 1);
  await api("/document", null, 200, second.revision);
  assert.equal((await send("done")).mode, "general");
});

test("local browser origins work and unrelated websites cannot modify the document", async t => {
  let writes = 0;
  const server = createApp({ current: () => null, replaceDocument: () => writes++ }).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  const url = `http://127.0.0.1:${server.address().port}/document`;
  const origin = "http://localhost:5173";
  const res = await fetch(url, { headers: { origin } });
  assert.equal(res.headers.get("access-control-allow-origin"), origin);
  const denied = await fetch(url, { method: "DELETE", headers: { origin: "https://example.org" } });
  assert.equal(denied.status, 403);
  assert.equal(writes, 0);
});

test("document mode stops after five model turns even if calls keep coming", async () => {
  let turns = 0;
  const tools = { search: async () => [{ page: 2, content: "refund", score: 0.75 }] };
  const result = await chat([], "refund?", tools, async () => {
    turns++;
    return search;
  });
  assert.equal(turns, 5);
  assert.equal(result.answer, fallback);
  assert.deepEqual(result.sources, []);
});

test("disconnect during embedding stops further calls and preserves the active document", async t => {
  const { promise: started, resolve: signalStart } = Promise.withResolvers();
  const { promise: release, resolve: resume } = Promise.withResolvers();
  let calls = 0, writes = 0;
  const db = { current: () => null, replaceDocument: () => writes++ };
  const ai = { async getEmbedding() { calls++; signalStart(); await release; return [1]; } };
  const app = createApp(db, ai);
  const { promise: closed, resolve: signalClose } = Promise.withResolvers();
  const server = app.listen(0, "127.0.0.1");
  server.prependOnceListener("request", (req, res) => res.once("close", signalClose));
  t.after(() => { resume(); server.close(); server.closeAllConnections(); });
  await new Promise(resolve => server.once("listening", resolve));
  const form = new FormData();
  form.append("file", new Blob(["word ".repeat(300)]), "large.txt");
  const controller = new AbortController();
  const pending = fetch(`http://127.0.0.1:${server.address().port}/upload`,
    { method: "POST", body: form, signal: controller.signal });
  await started;
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  await closed;
  resume();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 1);
  assert.equal(writes, 0);
});
