import { randomUUID } from "node:crypto";
import type { Logger } from "../../domain/ports/Logger.js";
import type { RoomLock } from "../../domain/ports/RoomLock.js";
import type { RedisClient } from "../redis/client.js";
import { DELETE_IF_MATCH_SCRIPT } from "../redis/scripts.js";

export interface RedisRoomLockOptions {
  keyPrefix?: string;
  lockTtlMs?: number;
  acquireTimeoutMs?: number;
  retryDelayMs?: number;
  logger?: Logger;
}

const DEFAULT_KEY_PREFIX = "ucaboot:";
const DEFAULT_LOCK_TTL_MS = 5_000;
const DEFAULT_ACQUIRE_TIMEOUT_MS = 5_000;
const DEFAULT_RETRY_DELAY_MS = 20;

export class RedisRoomLock implements RoomLock {
  private readonly keyPrefix: string;
  private readonly lockTtlMs: number;
  private readonly acquireTimeoutMs: number;
  private readonly retryDelayMs: number;
  private readonly logger?: Logger;

  constructor(
    private readonly client: RedisClient,
    options: RedisRoomLockOptions = {},
  ) {
    this.keyPrefix = options.keyPrefix ?? DEFAULT_KEY_PREFIX;
    this.lockTtlMs = options.lockTtlMs ?? DEFAULT_LOCK_TTL_MS;
    this.acquireTimeoutMs = options.acquireTimeoutMs ?? DEFAULT_ACQUIRE_TIMEOUT_MS;
    this.retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
    this.logger = options.logger;
  }

  async run<T>(key: string, task: () => Promise<T>): Promise<T> {
    const redisKey = `${this.keyPrefix}lock:${key}`;
    const ownerToken = randomUUID();
    await this.acquire(redisKey, ownerToken, key);
    try {
      return await task();
    } finally {
      await this.release(redisKey, ownerToken, key);
    }
  }

  private async acquire(redisKey: string, ownerToken: string, logicalKey: string): Promise<void> {
    const deadline = Date.now() + this.acquireTimeoutMs;
    while (true) {
      const acquired = await this.client.set(redisKey, ownerToken, {
        NX: true,
        PX: this.lockTtlMs,
      });
      if (acquired === "OK") return;
      if (Date.now() >= deadline) {
        throw new Error(`failed to acquire redis lock for ${logicalKey}`);
      }
      await delay(this.retryDelayMs);
    }
  }

  private async release(redisKey: string, ownerToken: string, logicalKey: string): Promise<void> {
    try {
      await this.client.eval(DELETE_IF_MATCH_SCRIPT, {
        keys: [redisKey],
        arguments: [ownerToken],
      });
    } catch (error) {
      this.logger?.error("failed to release redis lock", {
        key: logicalKey,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
