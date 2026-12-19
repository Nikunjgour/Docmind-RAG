// Offline tests ke liye Express ko fake storage aur AI ke saath chalao.
import express from "express";
import { configureApp } from "../src/app.js";

// Har test ko alag counters aur credentials milte hain. Real API call nahi hoti.
export function testApp(db, ai, secret, settings = {}) {
  const app = express();
  app.locals.db = db;
  app.locals.ai = ai;
  app.locals.env = { ...settings, JWT_SECRET: secret };
  configureApp(app);
  return app;
}
