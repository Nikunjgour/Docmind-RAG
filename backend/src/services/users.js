// User records ka signup, login, block aur password update sambhalo.
import User from "../models/User.js";

// Signup ke validated fields se naya account banao.
export function createUser(fields) {
  return User.create(fields);
}

// Sirf login mein email ke saath hash bhi chahiye.
export function userByEmail(email) {
  return User.findOne({ email }).select("+passwordHash").lean();
}

// JWT ke ID se active profile laao.
export function userById(id) {
  return User.findById(id).lean();
}

// Sahi aur abhi bhi valid password par hi login ka time badlo.
export async function recordLogin(id, passwordHash) {
  const result = await User.updateOne(
    { _id: id, passwordHash, blocked: { $ne: true } },
    { $set: { lastLoginAt: new Date() } },
  );
  return result.matchedCount > 0;
}

// Block flag badlo aur sirf status do.
export async function setBlocked(id, blocked) {
  const result = await User.updateOne({ _id: id }, { $set: { blocked } });
  return result.matchedCount ? { blocked } : null;
}

// Hash badalne par purane login tokens bhi expire karo.
export async function resetPassword(id, passwordHash) {
  const result = await User.updateOne({ _id: id }, { $set: { passwordHash }, $inc: { tokenVersion: 1 } });
  return result.matchedCount ? { ok: true } : null;
}
