// Server aur evaluation ke liye env load karo aur Atlas ka DNS workaround rakho.
import "dotenv/config";
import dns from "node:dns";

// Atlas ke DNS lookup ke liye purana workaround rakho.
dns.setServers(["8.8.8.8", "1.1.1.1"]);

// Startup se pehle zaroori settings padho aur missing key ka naam batao.
export function checkEnvironment() {
  for (const key of [
    "MONGODB_URI",
    "GEMINI_API_KEY",
    "GEN_MODEL",
    "EMBED_MODEL",
    "JWT_SECRET",
    "FRONTEND_URL",
    "GEOCODING_URL",
    "FORECAST_URL",
    "PORT",
  ]) {
    if (!process.env[key]?.trim()) throw new Error(`Set ${key} in backend/.env`);
  }
}

// JWT sign karne se pehle secret ki length check karo.
export function checkSecret(secret) {
  if (!secret || Buffer.byteLength(secret.trim()) < 32)
    throw new Error("Set JWT_SECRET to at least 32 random bytes in backend/.env.");
}
