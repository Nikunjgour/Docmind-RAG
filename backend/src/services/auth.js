// User input validate karo, password verify karo aur saat din ka JWT do.
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { RequestError } from "../utils/RequestError.js";

// DB record se sirf profile ke public fields nikaalo, hash kabhi response mein na bhejo.
export function profile(user) {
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

// Account ID ko saat din ke liye sign karo aur public profile ke saath token do.
function session(user, secret) {
  const token = jwt.sign({ version: user.tokenVersion ?? 0 }, secret, {
    subject: String(user._id),
    algorithm: "HS256",
    expiresIn: "7d",
  });
  return { token, user: profile(user) };
}

// Naam, email aur password check karo. DB mein keval bcrypt hash rakho.
export async function signup(body, { db, secret }) {
  const { name, password } = body ?? {};
  const email = cleanEmail(body?.email);
  if (typeof name !== "string" || !name.trim() || name.trim().length > 80)
    throw new RequestError("Enter a name of up to 80 characters.", 400);
  if (!email) throw new RequestError("Enter a valid email address.", 400);
  if (!validPassword(password))
    throw new RequestError("Use at least 8 characters and at most 72 bytes for your password.", 400);
  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await db.createUser({ name: name.trim(), email, passwordHash, lastLoginAt: new Date() });
    return session(user, secret);
  } catch (err) {
    // Ek saath do signup aayein tab bhi unique email index duplicate rokega.
    if (err.code === 11000) throw new RequestError("An account with this email already exists.", 409);
    throw err;
  }
}

// Email se record lo, password milne par hi token do. Dono galtiyon ka message ek hai.
export async function login(body, { db, secret }) {
  const email = cleanEmail(body?.email);
  const password = body?.password;
  const invalid = new RequestError("Invalid email or password", 401);
  if (!email || !validPassword(password)) throw invalid;
  const user = await db.userByEmail(email);
  // Unknown email par bhi bcrypt ka kaam karo taaki response ka samay milta-julta rahe.
  if (!user) {
    await bcrypt.hash(password, 12);
    throw invalid;
  }
  if (!(await bcrypt.compare(password, user.passwordHash))) throw invalid;
  // Block ya reset saath mein hua ho toh purane password se token mat do.
  if (user.blocked || !(await db.recordLogin(user._id, user.passwordHash)))
    throw new RequestError("Account unavailable.", 403);
  return session(user, secret);
}

// Bearer header se token nikaalo. Missing token par undefined milega.
export function bearer(header) {
  return /^Bearer (\S+)$/i.exec(header ?? "")?.[1];
}

// JWT ki signature aur expiry check karke claims do.
export function verify(token, secret, message) {
  try {
    return jwt.verify(token, secret, { algorithms: ["HS256"] });
  } catch {
    throw new RequestError(message, 401);
  }
}
