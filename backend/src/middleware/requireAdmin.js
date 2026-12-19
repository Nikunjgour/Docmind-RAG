// Admin routes par role, subject aur expiry check karo.
import { bearer, verify } from "../services/auth.js";

// Login bina bearer ke hota hai. Normal token kabhi accept mat karo.
export function checkAdmin(req, res, next) {
  const { secret, admin } = req.app.locals;
  const token = bearer(req.get("Authorization"));
  if (token) {
    req.adminClaims = verify(token, secret, "Admin login required.");
    if (req.adminClaims.role !== "admin") {
      return res.status(403).json({ error: "Admin access required." });
    }
  }
  if (!admin.hash) return res.status(503).json({ error: "Admin access disabled." });
  next();
}

// Verified role, subject aur expiry milne par hi private API chalao.
export function requireAdmin(req, res, next) {
  const claims = req.adminClaims;
  if (claims?.sub !== "admin" || claims.role !== "admin" || !claims.exp)
    return res.status(401).json({ error: "Admin login required." });
  next();
}
