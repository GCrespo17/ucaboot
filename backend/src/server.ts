import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createApp } from "./app.js";
import { buildContainer } from "./container.js";
import { db } from "./infra/db/client.js";
import { ConsoleLogger } from "./infra/logging/consoleLogger.js";
import { createRedisClient } from "./infra/redis/client.js";
import { env } from "./config/env.js";
import { registerSocketHandlers } from "./controllers/sockets/registerSocketHandlers.js";
import { createSocketServer } from "./controllers/sockets/socket.js";

// Applies pending migrations (none exist until the first domain table is generated)
if (existsSync("./drizzle/meta/_journal.json")) {
  await migrate(db, { migrationsFolder: "./drizzle" });
}

const logger = new ConsoleLogger();
const redis = createRedisClient(env.REDIS_URL, logger);
await redis.connect();

// Express must be the server's request listener before Socket.IO attaches: engine.io wraps the
// existing listeners so /socket.io/ requests never reach Express. A listener added afterwards
// would also answer them, and the double response crashes Node (ERR_HTTP_HEADERS_SENT).
// `app` is assigned before listen(), so no request can hit it uninitialized.
const httpServer = createServer((req, res) => app(req, res));
const io = createSocketServer(httpServer);
const container = buildContainer(io, redis, logger);
const app = createApp(container);

registerSocketHandlers(io, container);

httpServer.listen(env.PORT, () => {
  container.logger.info("API listening", { port: env.PORT });
});

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info("shutting down", { signal });
  // Socket.IO v4 closes the attached httpServer as part of io.close()
  await new Promise<void>((resolve) => io.close(() => resolve()));
  try {
    await redis.quit();
  } catch (error) {
    logger.error("failed to close redis client", {
      reason: error instanceof Error ? error.message : String(error),
    });
  }
  try {
    await container.errorReporter.close(2000);
  } catch (error) {
    logger.error("failed to flush error reporter", {
      reason: error instanceof Error ? error.message : String(error),
    });
  }
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
