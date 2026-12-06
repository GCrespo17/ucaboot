import type { RedisClient } from "./client.js";

const TIMEOUT_MS = 2000;

// Health check for Redis: PING must answer PONG within 2 s
export function makeRedisHealthCheck(client: RedisClient): () => Promise<void> {
  return async () => {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("redis ping timed out")), TIMEOUT_MS);
    });
    try {
      const ping = client.ping();
      // Prevent unhandled rejection if ping fails after the timeout already won the race
      ping.catch(() => {});
      const response = await Promise.race([ping, timeout]);
      if (response !== "PONG") {
        throw new Error(`unexpected redis ping response: ${response}`);
      }
    } finally {
      clearTimeout(timer);
    }
  };
}
