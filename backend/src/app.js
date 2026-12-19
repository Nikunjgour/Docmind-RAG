// Express ke common middleware aur routes ko request ke order mein jodo.
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { checkSecret } from "./config/env.js";
import * as database from "./services/storage.js";
import * as gemini from "./services/ai.js";
import { adminSettings } from "./services/adminAuth.js";
import { RequestError } from "./utils/RequestError.js";
import { requireUser } from "./middleware/auth.js";
import { startLimits, rateLimit, authLimit } from "./middleware/rateLimit.js";
import { notFound, errorHandler } from "./middleware/errorHandler.js";
import auth from "./routes/auth.js";
import admin from "./routes/admin.js";
import chats from "./routes/chats.js";
import documents from "./routes/documents.js";

// Browser origin ko env ki allowed list se milaao.
function configureCors(app) {
  const allowed = process.env.FRONTEND_URL?.split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  // Missing ya allowed origin ko aage jaane do, baaki ko 403 do.
  function allowOrigin(origin, done) {
    if (!origin || allowed?.includes(origin)) return done(null, true);
    done(new RequestError("Origin not allowed.", 403));
  }
  app.use(cors({ origin: allowOrigin }));
}

// Login aur chat ke private responses browser cache mein mat rakho.
function noStore(req, res, next) {
  res.set("Cache-Control", "no-store");
  next();
}

// Bina login ke server status do.
function health(req, res) {
  res.json({ status: "ok" });
}

// App par normal services rakho. Offline tests apne fake DB aur AI use karte hain.
export function configureApp(app) {
  const settings = app.locals.env ?? process.env;
  checkSecret(settings.JWT_SECRET);
  app.locals.secret = settings.JWT_SECRET;
  app.locals.admin = adminSettings(settings);
  app.locals.db ??= database;
  app.locals.ai ??= gemini;
  // Har app ki apni list queue aur busy chat IDs rakho.
  app.locals.lists = new Map();
  app.locals.busy = new Set();
  startLimits(app);

  // Render ke ek proxy hop ke peeche asli request IP se rate limit lagao.
  app.set("trust proxy", 1);
  app.use(helmet());
  configureCors(app);
  app.use(rateLimit);
  app.use(express.json({ limit: "32kb" }));
  app.get("/health", health);
  app.use(["/auth", "/chats", "/admin"], noStore);

  // Upload padhne se pehle bhi user verify karo. Admin ka login alag hai.
  app.use("/admin", admin);
  app.use("/auth", authLimit, auth);
  app.use("/chats", requireUser, chats, documents);
  app.use(notFound);
  app.use(errorHandler);
}
