import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createRedisClient, type RedisClient } from "../../src/infra/redis/client.js";
import { makeRedisHealthCheck } from "../../src/infra/redis/health.js";
import { RedisRoomStateStore } from "../../src/infra/state/redisRoomStateStore.js";
import { makeLobby } from "../domain/fixtures.js";
import { SilentLogger } from "../services/fakes.js";
import { FakeRedisClient } from "./fakeRedisClient.js";
import { describeRoomStateStoreContract } from "./roomStateStoreContract.js";

describeRoomStateStoreContract(
  "RedisRoomStateStore (FakeRedisClient)",
  () => new RedisRoomStateStore(new FakeRedisClient().asRedisClient(), { keyPrefix: "test:" }),
);

describe("RedisRoomStateStore — TTLs y puntero huérfano", () => {
  it("aplica TTL activo (2h) para salas abiertas y TTL corto (30m) para salas finalizadas o cerradas", async () => {
    const fake = new FakeRedisClient();
    const store = new RedisRoomStateStore(fake.asRedisClient(), { keyPrefix: "test:" });
    const lobby = makeLobby(1);

    await store.insertIfAbsent(lobby);
    expect(fake.ttlsSeconds.get("test:room:123456")).toBe(7200);
    expect(fake.ttlsSeconds.get("test:host:host1:open")).toBe(7200);
    expect(fake.ttlsSeconds.get("test:token:token-p1")).toBe(7200);

    await store.save({ ...lobby, phase: "closed" }, { kind: "closeRoom", tokens: ["token-p1"], reason: "hostClosed" });
    expect(fake.ttlsSeconds.get("test:room:123456")).toBe(1800);
    expect(fake.ttlsSeconds.get("test:token:token-p1")).toBe(1800);
    expect(fake.data.has("test:host:host1:open")).toBe(false);
  });

  it("limpia un puntero host:<hostId>:open huérfano si la sala ya expiró", async () => {
    const fake = new FakeRedisClient();
    const store = new RedisRoomStateStore(fake.asRedisClient(), { keyPrefix: "test:" });
    fake.data.set("test:host:host1:open", "999999");

    expect(await store.findOpenByHost("host1")).toBeNull();
    expect(fake.data.has("test:host:host1:open")).toBe(false);
  });
});

describe("makeRedisHealthCheck", () => {
  it("resuelve si Redis responde PONG y rechaza si falla", async () => {
    const fake = new FakeRedisClient();
    const check = makeRedisHealthCheck(fake.asRedisClient());
    await expect(check()).resolves.toBeUndefined();

    fake.shouldFailPing = true;
    await expect(check()).rejects.toThrow("connection refused");
  });
});

const liveRedisUrl = process.env.REDIS_URL;

describe.runIf(Boolean(liveRedisUrl))("RedisRoomStateStore (live Redis)", () => {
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

  describeRoomStateStoreContract(
    "contrato completo sobre Redis real",
    () => new RedisRoomStateStore(client, { keyPrefix }),
  );
});
