// Har IP ke general aur auth requests alag gino.
import { RequestError } from "../utils/RequestError.js";

// Har app ke counters ek minute baad reset karo.
export function startLimits(app) {
  const general = new Map();
  const auth = new Map();
  app.locals.limits = { general, auth };
  setInterval(() => general.clear(), 60000).unref();
  setInterval(() => auth.clear(), 60000).unref();
}

// IP ka counter badhao aur limit ke baad 429 do.
function count(counts, ip, limit) {
  const current = (counts.get(ip) ?? 0) + 1;
  counts.set(ip, current);
  if (current > limit) throw new RequestError("Too many requests. Try again in a minute.", 429);
}

// Har route ke liye ek minute mein 60 requests allow karo.
export function rateLimit(req, res, next) {
  count(req.app.locals.limits.general, req.ip, 60);
  next();
}

// Auth ke liye ek minute mein sirf das requests allow karo.
export function authLimit(req, res, next) {
  count(req.app.locals.limits.auth, req.ip, 10);
  next();
}
