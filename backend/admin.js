import { Router } from "express";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { validPassword } from "./auth.js";

// Fixed size digest se email compare karo aur bcrypt ki byte limit se bacho.
function digest(value) {
  return createHash("sha256").update(value).digest();
}

// Query se page aur chhoti search string lo, limit ko 50 tak rakho.
function filters(query) {
  const page = Math.min(1000000, Math.max(1, parseInt(query.page, 10) || 1));
  const limit = Math.min(50, Math.max(1, parseInt(query.limit, 10) || 20));
  const search = typeof query.search === "string" ? query.search.trim().slice(0, 100) : "";
  return { page, limit, search };
}

// Env se ek admin taiyaar karo. Galat config par sirf admin band rahega.
export function createAdmin(db, secret, env) {
  const router = Router();
  const email = env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = env.ADMIN_PASSWORD;
  const enabled = email && password?.trim() &&
    (env.NODE_ENV !== "production" || Array.from(password).length >= 12);
  if (!enabled) console.warn("Admin disabled. Set ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters in production).");
  const hash = enabled && bcrypt.hashSync(digest(password).toString("hex"), 12);
  const attempts = new Map();

  // Sirf action aur ID save karo. Body, search aur token kabhi mat likho.
  function audit(req, action, target = "") {
    return db.audit({ action, target, timestamp: new Date(), ip: req.ip });
  }

  // Normal token ko admin login par bhi accept mat karo. Login bina bearer ke hota hai.
  router.use(async (req, res, next) => {
    const token = /^Bearer (\S+)$/i.exec(req.get("Authorization") ?? "")?.[1];
    if (token) {
      try {
        req.adminClaims = jwt.verify(token, secret, { algorithms: ["HS256"] });
      } catch {
        return res.status(401).json({ error: "Admin login required." });
      }
      if (req.adminClaims.role !== "admin")
        return res.status(403).json({ error: "Admin access required." });
    }
    if (!enabled) return res.status(503).json({ error: "Admin access disabled." });
    next();
  });

  // Ek IP ki paanch galtiyon par 15 minute roko. Saath aaye requests bhi pehle gino.
  router.post("/auth/login", async (req, res) => {
    const now = Date.now();
    for (const [ip, state] of attempts) if (state.until <= now) attempts.delete(ip);
    const state = attempts.get(req.ip) ?? { count: 0, failures: 0, until: now + 60000 };
    attempts.set(req.ip, state);
    if (state.failures >= 5 || ++state.count > 5) {
      await audit(req, "login.limited");
      return res.status(429).set("Retry-After", String(Math.ceil((state.until - now) / 1000)))
        .json({ error: "Too many attempts. Try again later." });
    }
    const input = req.body ?? {};
    const name = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
    const candidate = typeof input.password === "string" ? input.password : "";
    const match = await bcrypt.compare(digest(candidate).toString("hex"), hash);
    if (!timingSafeEqual(digest(name), digest(email)) || !match) {
      if (++state.failures >= 5) state.until = Date.now() + 900000;
      await audit(req, "login.failed");
      return res.status(401).json({ error: "Invalid email or password" });
    }
    await audit(req, "login.success");
    res.json({ token: jwt.sign({ role: "admin" }, secret,
      { algorithm: "HS256", subject: "admin", expiresIn: "2h" }) });
  });

  // Verified role, subject aur expiry milne par hi private API chalao.
  function requireAdmin(req, res, next) {
    const claims = req.adminClaims;
    if (claims?.sub !== "admin" || claims.role !== "admin" || !claims.exp)
      return res.status(401).json({ error: "Admin login required." });
    next();
  }
  router.use(requireAdmin);

  // Pehle audit entry likho, phir kaam karo. Missing record ko 404 do.
  function action(name, run) {
    return async (req, res) => {
      const { id, chatId } = req.params;
      if (id && !/^[a-f\d]{24}$/i.test(id)) return res.status(404).json({ error: "User not found." });
      await audit(req, name, id ?? chatId ?? "");
      const result = await run(req);
      if (result == null) return res.status(404).json({ error: "Record not found." });
      if (result.error) return res.status(400).json(result);
      res.json(result);
    };
  }

  // Dashboard, paginated lists aur read-only support history do.
  router.get("/stats", action("stats", () => db.adminStats()));
  router.get("/system", action("system", () => db.adminSystem()));
  router.get("/logs", action("logs", req => db.adminList("logs", filters(req.query))));
  router.get("/users", action("users", req => db.adminList("users", filters(req.query))));
  router.get("/users/:id", action("user.detail", req => db.adminUser(req.params.id)));
  router.get("/chats", action("chats", req => db.adminList("chats", filters(req.query))));
  router.get("/chats/:chatId/messages", action("chat.messages", async req => {
    const chat = await db.adminChat(req.params.chatId);
    return chat && { messages: await db.history(chat.chatId) };
  }));

  // Block flag ko har user request par dobara check kiya jaata hai.
  for (const verb of ["block", "unblock"]) {
    router.patch("/users/:id/" + verb, action("user." + verb, req =>
      db.setBlocked(req.params.id, verb === "block")));
  }

  // Naya password hash karo. Generated password sirf isi response mein do.
  router.post("/users/:id/reset-password", action("user.reset", async req => {
    const generated = req.body?.password === undefined;
    const value = generated ? randomBytes(18).toString("base64url") : req.body.password;
    if (!validPassword(value)) return { error: "Use at least 8 characters and at most 72 bytes." };
    const saved = await db.resetPassword(req.params.id, await bcrypt.hash(value, 12));
    return saved && { ok: true, ...(generated && { temporaryPassword: value }) };
  }));

  // Account ya ek chat ka saara linked data transaction mein hatao.
  router.delete("/users/:id", action("user.delete", req => db.deleteUser(req.params.id)));
  router.delete("/chats/:chatId", action("chat.delete", async req => {
    const chat = await db.adminChat(req.params.chatId);
    if (!chat) return null;
    await db.deleteChat(chat);
    return { ok: true };
  }));
  return router;
}
