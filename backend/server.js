// Sirf server start karo aur band hone par connections saaf karo.
import express from "express";
import { pathToFileURL } from "node:url";
import { checkEnvironment } from "./src/config/env.js";
import * as database from "./src/config/db.js";
import { configureApp } from "./src/app.js";

// Server start karne se pehle env aur DB check karo.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  checkEnvironment();
  const app = express();
  configureApp(app);
  await database.connectDB();
  const port = Number(process.env.PORT);
  const server = app.listen(port, () => console.log(`DocMind API listening on port ${port}`));

  // Deploy ya Ctrl+C par naye requests roko. Active streams ko khatam hone ka samay do.
  let stopping = false;
  // Signal milne par ek baar HTTP aur Mongo connections band karo.
  async function shutdown() {
    if (stopping) return;
    stopping = true;
    const deadline = setTimeout(() => server.closeAllConnections(), 24000);
    deadline.unref();
    await new Promise((resolve) => server.close(resolve));
    clearTimeout(deadline);
    await database.disconnectDB();
  }
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}
