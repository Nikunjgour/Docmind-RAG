// Unknown route aur request errors ko purane JSON format mein bhejo.
import multer from "multer";
import { RequestError } from "../utils/RequestError.js";

// Unknown URL ko 404 do.
export function notFound(req, res) {
  res.status(404).json({ error: "Route not found." });
}

// Client ko saaf error do, logs mein request ya credentials mat likho.
export function errorHandler(err, req, res, next) {
  if (err.retryAfter) res.set("Retry-After", String(err.retryAfter));
  if (err instanceof RequestError) return res.status(err.status).json({ error: err.message });
  if (err.code === "LIMIT_FILE_SIZE" || err.type === "entity.too.large")
    return res.status(413).json({ error: "Request too large. Files must be 10 MB or smaller." });
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Send a valid JSON body." });
  if (
    err instanceof multer.MulterError ||
    err.message?.startsWith("Multipart:") ||
    err.message === "Unexpected end of form"
  )
    return res.status(400).json({ error: "Upload one complete document in the file field." });
  if (err.status === 429) return res.status(429).json({ error: "AI quota reached. Try again later." });
  console.error("Request failed", err.name, err.status);
  res.status(503).json({ error: "Cannot complete the request. Check the database and AI service." });
}
