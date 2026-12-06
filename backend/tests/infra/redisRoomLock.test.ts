import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createRedisClient, type RedisClient } from "../../src/infra/redis/client.js";
import { RedisRoomLock } from "../../src/infra/state/redisRoomLock.js";
import { SilentLogger } from "../services/fakes.js";
import { FakeRedisClient } from "./fakeRedisClient.js";
import { describeRoomLockContract } from "./roomLockContract.js";

describeRoomLockContract(
  "RedisRoomLock (FakeRedisClient)",
  () =>
    new RedisRoomLock(new FakeRedisClient().asRedisClient(), {
      keyPrefix: "test:",
      retryDelayMs: 5,
    }),
);

describe("RedisRoomLock — seguridad de propietario y timeout", () => {
  it("no borra el lock de otro propietario si expiró y otro proceso lo adquirió", async () => {
    const fake = new FakeRedisClient();
    const lock = new RedisRoomLock(fake.asRedisClient(), { keyPrefix: "test:", retryDelayMs: 5 });

    await lock.run("pin:1", async () => {
      // Simulate TTL expiry and another worker acquiring the same key
      fake.data.set("test:lock:pin:1", "other-owner-token");
    });

    expect(fake.data.get("test:lock:pin:1")).toBe("other-owner-token");
  });

  it("falla si supera acquireTimeoutMs mientras la llave sigue ocupada", async () => {
    const fake = new FakeRedisClient();
    fake.data.set("test:lock:pin:busy", "someone-else");
    const lock = new RedisRoomLock(fake.asRedisClient(), {
      keyPrefix: "test:",
      acquireTimeoutMs: 25,
      retryDelayMs: 5,
    });

    await expect(lock.run("pin:busy", async () => "never")).rejects.toThrow("failed to acquire redis lock");
  });
});

const liveRedisUrl = process.env.REDIS_URL;

describe.runIf(Boolean(liveRedisUrl))("RedisRoomLock (live Redis)", () => {
  const keyPrefix = `test:${randomUUID()}:`;
  let client: RedisClient;

  beforeAll(async () => {
    if (!liveRedisUrl) throw new Error("REDIS_URL is required");
    client = createRedisClient(liveRedisUrl, new SilentLogger());
    await client.connect();
  });

  afterEach(async () => {
    const keys = await client.keys(`${keyPrefix}*`);
    if (keys.length > 0) await client.del(keys);
  });

  afterAll(async () => {
    await client.quit();
  });

  describeRoomLockContract(
    "contrato completo sobre Redis real",
    () => new RedisRoomLock(client, { keyPrefix, retryDelayMs: 10 }),
  );
});
