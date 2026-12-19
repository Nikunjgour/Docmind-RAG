// Protected request mein user ki identity aur access dobara check karo.
import { bearer, verify, profile } from "../services/auth.js";

// Bearer token verify karke asli user dhoondo. Client ke bheje hue ID par bharosa mat karo.
export async function requireUser(req, res, next) {
  const { db, secret } = req.app.locals;
  const token = bearer(req.get("Authorization"));
  const claims = verify(token, secret, "Please log in again.");
  if (claims.role) return res.status(403).json({ error: "User account required." });
  // Har request mein latest block aur password reset status check karo.
  if (typeof claims.sub !== "string" || !claims.exp)
    return res.status(401).json({ error: "Please log in again." });
  const user = await db.userById(claims.sub);
  if (user?.blocked) return res.status(403).json({ error: "Account blocked." });
  if (!user || (claims.version ?? 0) !== (user.tokenVersion ?? 0))
    return res.status(401).json({ error: "Please log in again." });
  req.user = profile(user);
  req.userId = req.user.id;
  next();
}
