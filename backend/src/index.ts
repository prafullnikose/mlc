import express from "express";
import cors from "cors";
import { config } from "./config";
import { initSchema } from "./db";
import { attachRealtime } from "./realtime";
import { authRouter } from "./routes/auth";
import { contactsRouter } from "./routes/contacts";
import { devicesRouter } from "./routes/devices";
import { groupsRouter } from "./routes/groups";
import { meRouter } from "./routes/me";
import { usernamesRouter } from "./routes/usernames";

const app = express();

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) {
        callback(null, true);
        return;
      }
      if (
        origin === config.websiteDomain ||
        origin.startsWith("http://localhost:") ||
        origin.startsWith("http://127.0.0.1:") ||
        /^https?:\/\/192\.168\.\d{1,3}\.\d{1,3}(:\d+)?$/.test(origin) ||
        /^https?:\/\/10\.\d{1,3}\.\d{1,3}\.\d{1,3}(:\d+)?$/.test(origin) ||
        /^https?:\/\/172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}(:\d+)?$/.test(origin)
      ) {
        callback(null, true);
        return;
      }
      callback(new Error(`Origin not allowed: ${origin}`));
    },
    allowedHeaders: ["content-type", "authorization"],
  })
);

app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.use(authRouter);
app.use(meRouter);
app.use(usernamesRouter);
app.use(contactsRouter);
app.use(groupsRouter);
app.use(devicesRouter);

function main() {
  initSchema();
  const server = app.listen(config.port, "0.0.0.0", () => {
    console.log(`Multilingual Chat API listening on ${config.apiDomain}`);
    console.log(`WebSocket: ${config.apiDomain.replace(/^http/, "ws")}/ws`);
    console.log("Chat frames are end-to-end encrypted (MLS) and never stored; the server only relays ciphertext.");
    console.log(`SQLite: ${config.sqlitePath}`);
    console.log(`SMS provider: ${config.smsProvider}`);
  });
  attachRealtime(server);
  server.on("error", (error) => {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EADDRINUSE") {
      console.error(`Port ${config.port} is already in use. Stop the other Node API and try again.`);
    }
    console.error(error);
    process.exit(1);
  });
}

try {
  main();
} catch (error) {
  console.error(error);
  process.exit(1);
}
