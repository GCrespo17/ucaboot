import type { RedisClient } from "../../src/infra/redis/client.js";

interface SetOptions {
  NX?: boolean;
  EX?: number;
  PX?: number;
}

// Lightweight in-memory Redis double for unit-testing RedisRoomStateStore, RedisRoomLock, and pingRedis
// when a live Redis server is not running in the test environment.
export class FakeRedisClient {
  readonly data = new Map<string, string>();
  readonly ttlsSeconds = new Map<string, number>();
  pingResponse = "PONG";
  shouldFailPing = false;

  async ping(): Promise<string> {
    if (this.shouldFailPing) throw new Error("connection refused");
    return this.pingResponse;
  }

  async get(key: string): Promise<string | null> {
    return this.data.get(key) ?? null;
  }

  async set(key: string, value: string, options?: SetOptions): Promise<"OK" | null> {
    if (options?.NX && this.data.has(key)) return null;
    this.data.set(key, value);
    if (options?.EX !== undefined) this.ttlsSeconds.set(key, options.EX);
    return "OK";
  }

  async del(key: string): Promise<number> {
    this.ttlsSeconds.delete(key);
    return this.data.delete(key) ? 1 : 0;
  }

  async eval(
    _script: string,
    options: { keys: string[]; arguments: string[] },
  ): Promise<number> {
    const key = options.keys[0];
    const expected = options.arguments[0];
    if (!key) return 0;
    if (this.data.get(key) === expected) {
      this.data.delete(key);
      this.ttlsSeconds.delete(key);
      return 1;
    }
    return 0;
  }

  multi() {
    const ops: Array<() => Promise<unknown>> = [];
    const tx = {
      set: (key: string, value: string, options?: SetOptions) => {
        ops.push(() => this.set(key, value, options));
        return tx;
      },
      del: (key: string) => {
        ops.push(() => this.del(key));
        return tx;
      },
      eval: (script: string, options: { keys: string[]; arguments: string[] }) => {
        ops.push(() => this.eval(script, options));
        return tx;
      },
      exec: async () => {
        const results: unknown[] = [];
        for (const op of ops) {
          results.push(await op());
        }
        return results;
      },
    };
    return tx;
  }

  asRedisClient(): RedisClient {
    return this as unknown as RedisClient;
  }
}
