import { createClient } from "redis";
import type { Logger } from "../../domain/ports/Logger.js";

// Compatible with local Redis (redis://) and Upstash TLS (rediss://)
export function createRedisClient(url: string, logger: Logger) {
  const client = createClient({ url });
  client.on("error", (error: unknown) => {
    logger.error("redis client error", {
      reason: error instanceof Error ? error.message : String(error),
    });
  });
  return client;
}

export type RedisClient = ReturnType<typeof createRedisClient>;
