import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import express from "express";
import { createApp } from "./app.js";
import { loadConfig } from "./config/env.js";
import { connectServices } from "./services/connections.js";
import { createLogger } from "./utils/logger.js";

const config = loadConfig();
const logger = createLogger(config);
const dependencies = await connectServices(config);
const apiApp = createApp({
  config,
  getServiceStatus: dependencies.getStatus,
  redisClient: dependencies.redisClient
});
const app = express();
if (config.NODE_ENV === "production") {
  const webDistPath = fileURLToPath(new URL("../../web/dist", import.meta.url));
  app.use(express.static(webDistPath));
}
app.use(apiApp);
const server = createServer(app);

server.listen(config.API_PORT, "0.0.0.0", () => {
  logger.info({ port: config.API_PORT }, "API server listening");
});

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "Shutting down");
  const closeServer = new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  try {
    await Promise.all([closeServer, dependencies.close()]);
    process.exitCode = 0;
  } catch (error) {
    logger.error({ err: error }, "Graceful shutdown failed");
    process.exitCode = 1;
  }
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
