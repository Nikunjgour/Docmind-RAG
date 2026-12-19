import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

// DB record se sirf profile ke public fields nikaalo, hash kabhi response mein na bhejo.
function profile(user) {
  return { id: String(user._id), name: user.name, email: user.email, createdAt: user.createdAt };
}

// Form ki email ko normalize karo aur galat input par khaali string do.
function cleanEmail(value) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return email.length <= 254 && /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email) ? email : "";
}

// Bcrypt 72 bytes tak padhta hai, isliye lambe password ko chupchaap kaatna nahi hai.
export function validPassword(value) {
  return typeof value === "string" && Array.from(value).length >= 8 && !bcrypt.truncates(value);
}

// DB aur server secret se auth routes aur protected requests ka middleware banao.
export function createAuth(db, secret) {
  if (!secret || Buffer.byteLength(secret.trim()) < 32)
    throw new Error("Set JWT_SECRET to at least 32 random bytes in backend/.env.");
  const router = Router();

  // Account ID ko saat din ke liye sign karo aur public profile ke saath token do.
  function session(user) {
    const token = jwt.sign({ version: user.tokenVersion ?? 0 }, secret, { subject: String(user._id), algorithm: "HS256", expiresIn: "7d" });
    return { token, user: profile(user) };
  }

  // Bearer token verify karke asli user dhoondo. Client ke bheje hue ID par bharosa mat karo.
  async function requireUser(req, res, next) {
    const token = /^Bearer ([^\s]+)$/i.exec(req.get("Authorization") ?? "")?.[1];
    let claims;
    try {
      claims = jwt.verify(token, secret, { algorithms: ["HS256"] });
    } catch {
      return res.status(401).json({ error: "Please log in again." });
    }
    if (claims.role) return res.status(403).json({ error: "User account required." });
    const user = typeof claims.sub === "string" && claims.exp && await db.userById(claims.sub);
    if (user?.blocked) return res.status(403).json({ error: "Account blocked." });
    if (!user || (claims.version ?? 0) !== (user.tokenVersion ?? 0)) return res.status(401).json({ error: "Please log in again." });
    req.user = profile(user);
    req.userId = req.user.id;
    next();
  }

  // Naam, email aur password check karo. DB mein keval bcrypt hash rakho.
  router.post("/signup", async (req, res) => {
    const { name, password } = req.body ?? {};
    const email = cleanEmail(req.body?.email);
    if (typeof name !== "string" || !name.trim() || name.trim().length > 80)
      return res.status(400).json({ error: "Enter a name of up to 80 characters." });
    if (!email) return res.status(400).json({ error: "Enter a valid email address." });
    if (!validPassword(password))
      return res.status(400).json({ error: "Use at least 8 characters and at most 72 bytes for your password." });
    try {
      const passwordHash = await bcrypt.hash(password, 12);
      const user = await db.createUser({ name: name.trim(), email, passwordHash, lastLoginAt: new Date() });
      res.status(201).json(session(user));
    } catch (err) {
      // Ek saath do signup aayein tab bhi unique email index duplicate rokega.
      if (err.code === 11000) return res.status(409).json({ error: "An account with this email already exists." });
      throw err;
    }
  });

  // Email se record lo, password milne par hi token do. Dono galtiyon ka message ek hai.
  router.post("/login", async (req, res) => {
    const email = cleanEmail(req.body?.email);
    const password = req.body?.password;
    const invalid = { error: "Invalid email or password" };
    if (!email || !validPassword(password)) return res.status(401).json(invalid);
    const user = await db.userByEmail(email);
    // Unknown email par bhi bcrypt ka kaam karo taaki response ka samay milta-julta rahe.
    if (!user) {
      await bcrypt.hash(password, 12);
      return res.status(401).json(invalid);
    }
    if (!await bcrypt.compare(password, user.passwordHash)) return res.status(401).json(invalid);
    // Block ya reset saath mein hua ho toh purane password se token mat do.
    if (user.blocked || !await db.recordLogin(user._id, user.passwordHash))
      return res.status(403).json({ error: "Account unavailable." });
    res.json(session(user));
  });

  // Reload par verified profile se frontend ka session wapas banta hai.
  router.get("/me", requireUser, (req, res) => res.json({ user: req.user }));
  return { router, requireUser };
}
