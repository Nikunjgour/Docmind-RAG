// Admin credentials aur per-IP lockout ko user login se alag sambhalo.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { RequestError } from "../utils/RequestError.js";

// Fixed size digest se email compare karo aur bcrypt ki byte limit se bacho.
function digest(value) {
  return createHash("sha256").update(value).digest();
}

// Env se ek admin taiyaar karo. Galat config par sirf admin band rahega.
export function adminSettings(env) {
  const email = env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = env.ADMIN_PASSWORD;
  const enabled =
    email && password?.trim() && (env.NODE_ENV !== "production" || Array.from(password).length >= 12);
  if (!enabled)
    console.warn("Admin disabled. Set ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters in production).");
  // Raw password ko session state mein mat rakho.
  let hash = null;
  if (enabled) hash = bcrypt.hashSync(digest(password).toString("hex"), 12);
  const attempts = new Map();
  return { email, hash, attempts };
}

// Har attempt pehle gino, taaki ek saath aayi requests bhi limit mein rahein.
async function checkAttempts(attempts, ip, db) {
  const now = Date.now();
  for (const [address, entry] of attempts) {
    if (entry.until <= now) attempts.delete(address);
  }
  const state = attempts.get(ip) ?? { count: 0, failures: 0, until: now + 60000 };
  attempts.set(ip, state);
  if (state.failures < 5) state.count += 1;
  if (state.failures >= 5 || state.count > 5) {
    await audit(db, ip, "login.limited");
    const error = new RequestError("Too many attempts. Try again later.", 429);
    error.retryAfter = Math.ceil((state.until - now) / 1000);
    throw error;
  }
  return state;
}

// Sirf action aur ID save karo. Body, search aur token kabhi mat likho.
export function audit(db, ip, action, target = "") {
  return db.audit({ action, target, timestamp: new Date(), ip });
}

// Admin login mein paanch galtiyon par 15 minute roko, sahi password par JWT do.
export async function login(input, ip, { db, secret, admin }) {
  const { attempts, email, hash } = admin;
  const state = await checkAttempts(attempts, ip, db);
  const name = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const candidate = typeof input.password === "string" ? input.password : "";
  const match = await bcrypt.compare(digest(candidate).toString("hex"), hash);
  if (!timingSafeEqual(digest(name), digest(email)) || !match) {
    state.failures += 1;
    if (state.failures >= 5) state.until = Date.now() + 900000;
    await audit(db, ip, "login.failed");
    throw new RequestError("Invalid email or password", 401);
  }
  await audit(db, ip, "login.success");
  const token = jwt.sign({ role: "admin" }, secret, {
    algorithm: "HS256",
    subject: "admin",
    expiresIn: "2h",
  });
  return { token };
}
