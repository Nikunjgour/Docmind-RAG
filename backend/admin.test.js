// admin ke HTTP aur service tests bina real APIs ke chalao.
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { testApp } from "./fixtures/app.js";
import { cascadeUser } from "./src/services/adminStore.js";
import { signupDays } from "./src/services/stats.js";

const secret = randomBytes(48).toString("hex");
const id = randomBytes(12).toString("hex");
const credentials = { email: "operator@example.org", password: randomBytes(20).toString("hex") };
const env = { ADMIN_EMAIL: credentials.email, ADMIN_PASSWORD: credentials.password, NODE_ENV: "production" };

// Local server aur fake storage se API check karo. Koi external call nahi hai.
async function fixture(t, config = env) {
  const logs = [];
  const user = { _id: id, passwordHash: await bcrypt.hash(credentials.password, 4) };
  const db = {
    audit: row => logs.push(row),
    adminStats: () => ({ totalUsers: 1 }),
    adminList: (kind, options) => ({ kind, ...options }),
    userById: () => user, userByEmail: () => user,
    recordLogin: () => true,
    setBlocked: (_, blocked) => { user.blocked = blocked; return { blocked }; },
    resetPassword: (_, hash) => { user.passwordHash = hash; user.tokenVersion = 1; return { ok: true }; },
    adminChat: key => key === "known" ? { chatId: key } : null,
    history: () => [{ role: "user", text: "sample" }],
  };
  const server = testApp(db, {}, secret, config).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  const { address, port } = server.address();

  // Status aur JSON dono check karo, token sirf header mein bhejo.
  async function api(path, expected, token, method = "GET", body) {
    const result = await fetch("http://" + address + ":" + port + path, {
      method, body: JSON.stringify(body),
      headers: { "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }) },
    });
    assert.equal(result.status, expected, path);
    assert.equal(result.headers.get("cache-control"), "no-store");
    return result.json();
  }
  return { api, logs, user };
}

// Role dono taraf alag rahe aur admin token do ghante hi chale.
test("admin and user tokens stay isolated across protected routes", async t => {
  const { api, logs } = await fixture(t);
  const normal = jwt.sign({ sub: id }, secret, { expiresIn: "7d" });
  for (const path of ["stats", "users", "chats", "logs", "system"]) {
    await api("/admin/" + path, 401);
    await api("/admin/" + path, 403, normal);
  }
  await api("/admin/users/" + id, 403, normal, "DELETE");
  await api("/admin/auth/login", 403, normal, "POST", credentials);
  const { token } = await api("/admin/auth/login", 200, null, "POST", credentials);
  const claims = jwt.verify(token, secret);
  assert.equal(claims.role, "admin");
  assert.equal(claims.exp - claims.iat, 7200);
  await api("/auth/me", 403, token);
  await api("/chats", 403, token);
  assert.equal((await api("/admin/stats", 200, token)).totalUsers, 1);
  const page = await api("/admin/users?page=-1&limit=600&search=abc", 200, token);
  assert.deepEqual(page, { kind: "users", page: 1, limit: 50, search: "abc" });
  await api("/admin/chats/unknown/messages", 404, token);
  assert.equal((await api("/admin/chats/known/messages", 200, token)).messages.length, 1);
  assert.equal(logs.at(-1).target, "known");
  assert.ok(!JSON.stringify(logs).includes(credentials.password));
});

// Block turant lage aur reset ke baad purani session wapas na chale.
test("block, unblock and password rotation affect existing user tokens", async t => {
  const { api, logs, user } = await fixture(t);
  const { token } = await api("/admin/auth/login", 200, null, "POST", credentials);
  const normal = jwt.sign({ sub: id }, secret, { expiresIn: "7d" });
  const base = "/admin/users/" + id;
  await api(base + "/block", 200, token, "PATCH");
  await api("/auth/me", 403, normal);
  await api("/chats", 403, normal);
  await api("/auth/login", 403, null, "POST", credentials);
  await api(base + "/unblock", 200, token, "PATCH");
  await api("/auth/me", 200, normal);
  await api(base + "/reset-password", 400, token, "POST", { password: "x" });
  const result = await api(base + "/reset-password", 200, token, "POST", {});
  assert.ok(await bcrypt.compare(result.temporaryPassword, user.passwordHash));
  assert.ok(!JSON.stringify(logs).includes(result.temporaryPassword));
  await api("/auth/me", 401, normal);
});

// Paanch galat login ke baad sahi password bhi lockout mein reject ho.
test("five failed admin logins trigger temporary lockout", async t => {
  const { api, logs } = await fixture(t);
  for (let i = 0; i < 5; i++) {
    const bad = await api("/admin/auth/login", 401, null, "POST", { ...credentials, password: "wrong" });
    assert.equal(bad.error, "Invalid email or password");
  }
  await api("/admin/auth/login", 429, null, "POST", credentials);
  assert.equal(logs.at(-1).action, "login.limited");
});

// Missing ya weak config par normal login chalta rahe.
test("disabled or weak production admin settings leave user auth available", async t => {
  for (const config of [{}, { ...env, ADMIN_PASSWORD: "weak" }]) {
    const { api } = await fixture(t, config);
    await api("/admin/auth/login", 503, null, "POST", credentials);
    await api("/auth/me", 200, jwt.sign({ sub: id }, secret, { expiresIn: "1h" }));
  }
});

// Delete mein har child cleanup ko wahi transaction aur sahi ID mile.
test("cascade clears only owned chat content in the account transaction", async () => {
  const session = {};
  const cleared = [];
  const users = { deleteOne: (query, opts) => {
    assert.deepEqual(query, { _id: id });
    assert.equal(opts.session, session);
    return { deletedCount: 1 };
  } };
  const chats = {
    find(query, _, opts) {
      assert.deepEqual(query, { userId: id });
      assert.equal(opts.session, session);
      return { lean: () => [{ chatId: "a" }, { chatId: "b" }] };
    },
    deleteMany(query, opts) {
      assert.equal(opts.session, session);
      assert.deepEqual(query, { userId: id });
      cleared.push("chats");
    },
  };
  await cascadeUser(id, session, users, chats, (key, tx) => {
    assert.equal(tx, session);
    cleared.push(key);
  });
  assert.deepEqual(cleared, ["a", "b", "chats"]);
  assert.equal(await cascadeUser(id, session, { deleteOne: () => ({ deletedCount: 0 }) }, {}), null);
});

// Saal badalne par bhi signup chart mein 14 UTC din rahein.
test("signup series fills missing UTC days", () => {
  const days = signupDays(Date.UTC(2026, 0, 1), [{ _id: "2026-01-01", count: 2 }]);
  assert.equal(days.length, 14);
  assert.deepEqual(days[0], { date: "2025-12-19", count: 0 });
  assert.equal(days.at(-1).count, 2);
});
