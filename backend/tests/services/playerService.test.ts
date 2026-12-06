import { describe, expect, it } from "vitest";
import type { Room } from "../../src/domain/game/model/room.js";
import type { RoomStateStore } from "../../src/domain/ports/RoomStateStore.js";
import { InMemoryRoomLock } from "../../src/infra/state/inMemoryRoomLock.js";
import { InMemoryRoomStateStore } from "../../src/infra/state/inMemoryRoomStateStore.js";
import { AppError } from "../../src/services/errors.js";
import { PlayerService } from "../../src/services/playerService.js";
import { toPlayerRoomSnapshot } from "../../src/views/playerViews.js";
import { T0, makeRoom, makeStartedRoom, playerOf, withPlayer } from "../domain/fixtures.js";
import { FakeClock, RecordingNotifier, SequenceIdGenerator } from "./fakes.js";

async function setup(room: Room = makeRoom(), store?: RoomStateStore) {
  const rooms = store ?? new InMemoryRoomStateStore();
  await rooms.insertIfAbsent(room);
  const notifier = new RecordingNotifier();
  const service = new PlayerService({
    rooms,
    lock: new InMemoryRoomLock(),
    clock: new FakeClock(T0),
    ids: new SequenceIdGenerator(),
    notifier,
  });
  return { service, rooms, notifier };
}

async function errorOf(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) return error;
    throw error;
  }
  throw new Error("expected an AppError");
}

describe("PlayerService.join", () => {
  it("debe rechazar un PIN con formato inválido sin consultar la sala", async () => {
    const { service } = await setup();
    expect((await errorOf(service.join({ pin: "12345", nickname: "Ana" }))).code).toBe("PIN_INVALID");
  });

  it("debe rechazar un PIN sin sala", async () => {
    const { service } = await setup();
    expect((await errorOf(service.join({ pin: "999999", nickname: "Ana" }))).code).toBe("PIN_NOT_FOUND");
  });

  it("debe unir al participante, guardar la sala y avisar una vez", async () => {
    const { service, rooms, notifier } = await setup();

    const { room, player, resumed } = await service.join({ pin: "123456", nickname: "  Ana " });

    expect(resumed).toBe(false);
    expect(player.nickname).toBe("Ana");
    expect(room.players).toHaveLength(1);
    expect((await rooms.get("123456"))?.players).toHaveLength(1);
    expect(notifier.notifications).toEqual([{ method: "lobbyChanged", pin: "123456", phase: "lobby" }]);
  });

  it("debe rechazar un apodo repetido sin avisar otra vez", async () => {
    const { service, notifier } = await setup();
    await service.join({ pin: "123456", nickname: "Ana" });

    expect((await errorOf(service.join({ pin: "123456", nickname: "ana " }))).code).toBe("NICKNAME_TAKEN");
    expect(notifier.notifications).toHaveLength(1);
  });

  it("debe rechazar un apodo inválido", async () => {
    const { service, notifier } = await setup();
    expect((await errorOf(service.join({ pin: "123456", nickname: "A" }))).code).toBe("NICKNAME_INVALID");
    expect(notifier.notifications).toHaveLength(0);
  });

  it("debe rechazar cuando la sala está llena", async () => {
    const { service } = await setup(makeRoom({ maxPlayers: 1 }));
    await service.join({ pin: "123456", nickname: "Ana" });

    expect((await errorOf(service.join({ pin: "123456", nickname: "Beto" }))).code).toBe("ROOM_FULL");
  });

  it("debe rechazar la unión a una sala ya comenzada", async () => {
    const { service } = await setup(makeStartedRoom(1));
    expect((await errorOf(service.join({ pin: "123456", nickname: "Beto" }))).code).toBe("GAME_ALREADY_STARTED");
  });

  it("debe tratar una sala terminada como inexistente", async () => {
    const { service } = await setup({ ...makeRoom(), phase: "final" });
    expect((await errorOf(service.join({ pin: "123456", nickname: "Ana" }))).code).toBe("PIN_NOT_FOUND");
  });

  it("debe admitir solo uno de varios ingresos simultáneos con el mismo apodo", async () => {
    const { service, rooms } = await setup();

    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => service.join({ pin: "123456", nickname: "Ana" })),
    );

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect((await rooms.get("123456"))?.players).toHaveLength(1);
  });
});

describe("PlayerService.join con token", () => {
  it("debe devolver al mismo jugador de la misma sala sin crecer la lista", async () => {
    const { service, notifier } = await setup();
    const first = await service.join({ pin: "123456", nickname: "Ana" });

    const again = await service.join({ pin: "123456", nickname: "Otro", token: first.player.token });

    expect(again.resumed).toBe(true);
    expect(again.player.id).toBe(first.player.id);
    expect(again.room.players).toHaveLength(1);
    expect(notifier.notifications).toHaveLength(1);
  });

  it("debe rechazar la unión a otra sala mientras el token sigue en un lobby", async () => {
    const { service, rooms } = await setup(withPlayer(makeRoom(), "p1", "Ana"));
    await rooms.insertIfAbsent({ ...makeRoom(), pin: "654321" });

    const error = await errorOf(service.join({ pin: "654321", nickname: "Ana", token: "token-p1" }));

    expect(error.code).toBe("ALREADY_IN_OTHER_ROOM");
    expect(error.details).toEqual({ pin: "123456" });
  });

  it("debe devolver la otra sala si su partida está en curso", async () => {
    const { service, rooms } = await setup(makeStartedRoom(1));
    await rooms.insertIfAbsent({ ...makeRoom(), pin: "654321" });

    const outcome = await service.join({ pin: "654321", nickname: "Ana", token: "token-p1" });

    expect(outcome.resumed).toBe(true);
    expect(outcome.room.pin).toBe("123456");
  });

  it("debe unir como nuevo si el token es de una sala terminada de otro PIN", async () => {
    const finished: Room = { ...withPlayer(makeRoom(), "p1", "Ana"), phase: "final" };
    const { service, rooms } = await setup(finished);
    await rooms.insertIfAbsent({ ...makeRoom(), pin: "654321" });

    const outcome = await service.join({ pin: "654321", nickname: "Ana", token: "token-p1" });

    expect(outcome.resumed).toBe(false);
    expect(outcome.room.pin).toBe("654321");
  });

  it("debe devolver al jugador de su sala terminada con el mismo PIN", async () => {
    const finished: Room = { ...withPlayer(makeRoom(), "p1", "Ana"), phase: "final" };
    const { service } = await setup(finished);

    const outcome = await service.join({ pin: "123456", nickname: "Ana", token: "token-p1" });

    expect(outcome.resumed).toBe(true);
    expect(outcome.player.id).toBe("p1");
  });

  it("debe ignorar un token desconocido y unir como nuevo", async () => {
    const { service } = await setup();
    const outcome = await service.join({ pin: "123456", nickname: "Ana", token: "nope" });
    expect(outcome.resumed).toBe(false);
  });

  it("debe permitir unirse como jugador nuevo si envía un token expulsado (HU-5.4 paso 5)", async () => {
    const { service, rooms } = await setup();
    const joined = await service.join({ pin: "123456", nickname: "Ana" });
    await service.kickPlayer("host1", "123456", joined.player.id);

    const fresh = await service.join({ pin: "123456", nickname: "Ana", token: joined.player.token });
    expect(fresh.resumed).toBe(false);
    expect(fresh.player.token).not.toBe(joined.player.token);
    expect(await rooms.lookupToken(joined.player.token)).toBeNull();
  });

  it("debe rechazar con PIN_NOT_FOUND si el token pertenece a esa misma sala cerrada", async () => {
    const { service, rooms } = await setup(withPlayer(makeRoom(), "p1", "Ana"));
    await rooms.save(
      { ...withPlayer(makeRoom(), "p1", "Ana"), phase: "closed" },
      { kind: "closeRoom", tokens: ["token-p1"], reason: "hostClosed" },
    );

    expect(
      (await errorOf(service.join({ pin: "123456", nickname: "Ana", token: "token-p1" }))).code,
    ).toBe("PIN_NOT_FOUND");
  });

  it("debe ignorar un token de sala cerrada si el PIN se reutilizó en una sala más nueva", async () => {
    const { service, rooms } = await setup(withPlayer(makeRoom(), "p1", "Ana"));
    await rooms.save(
      { ...withPlayer(makeRoom(), "p1", "Ana"), phase: "closed" },
      { kind: "closeRoom", tokens: ["token-p1"], reason: "hostClosed" },
    );

    // Simulate a newer room reusing the same PIN after expiration
    await rooms.save({ ...makeRoom(), createdAt: T0 + 60_000 });

    const outcome = await service.join({ pin: "123456", nickname: "Ana", token: "token-p1" });
    expect(outcome.resumed).toBe(false);
    expect(outcome.room.createdAt).toBe(T0 + 60_000);
  });
});

describe("PlayerService.resume (HU-10.1)", () => {
  it("restaura al participante por token en lobby, question, reveal y final", async () => {
    const { service, rooms } = await setup();
    const joined = await service.join({ pin: "123456", nickname: "Ana" });

    const inLobby = await service.resume(joined.player.token);
    expect(inLobby.resumed).toBe(true);
    expect(inLobby.player.id).toBe(joined.player.id);
    expect(inLobby.room.phase).toBe("lobby");

    for (const phase of ["question", "reveal", "final"] as const) {
      const current = await rooms.get("123456");
      if (!current) throw new Error("expected room");
      await rooms.save({ ...current, phase });
      const resumed = await service.resume(joined.player.token);
      expect(resumed.resumed).toBe(true);
      expect(resumed.room.phase).toBe(phase);
    }
  });

  it("rechaza con PLAYER_KICKED cuando el token fue expulsado (HU-5.4 FA2 / HU-10.1 FA1)", async () => {
    const { service } = await setup();
    const joined = await service.join({ pin: "123456", nickname: "Ana" });
    await service.kickPlayer("host1", "123456", joined.player.id);

    expect((await errorOf(service.resume(joined.player.token))).code).toBe("PLAYER_KICKED");
  });

  it("rechaza con ROOM_CLOSED y reason cuando la sala cerró (HU-10.1 FA1)", async () => {
    const { service, rooms } = await setup(withPlayer(makeRoom(), "p1", "Ana"));
    await rooms.save(
      { ...withPlayer(makeRoom(), "p1", "Ana"), phase: "closed" },
      { kind: "closeRoom", tokens: ["token-p1"], reason: "hostAbsent" },
    );

    const error = await errorOf(service.resume("token-p1"));
    expect(error.code).toBe("ROOM_CLOSED");
    expect(error.details).toEqual({ reason: "hostAbsent" });
  });

  it("rechaza con TOKEN_INVALID si el token no existe o el jugador ya salió (HU-10.1 FA1)", async () => {
    const { service } = await setup();
    expect((await errorOf(service.resume("unknown-token"))).code).toBe("TOKEN_INVALID");

    const joined = await service.join({ pin: "123456", nickname: "Ana" });
    await service.leaveRoom("123456", joined.player.id);
    expect((await errorOf(service.resume(joined.player.token))).code).toBe("TOKEN_INVALID");
  });
});

describe("PlayerService.kickPlayer (HU-4.5)", () => {
  it("expulsa al participante, marca su token, notifica y libera el apodo", async () => {
    const { service, rooms, notifier } = await setup(withPlayer(makeRoom(), "p1", "Ana"));

    const updated = await service.kickPlayer("host1", "123456", "p1");

    expect(updated.players).toEqual([]);
    expect((await rooms.get("123456"))?.players).toEqual([]);
    expect(await rooms.lookupToken("token-p1")).toEqual({
      status: "kicked",
      pin: "123456",
      roomCreatedAt: T0,
    });
    expect(notifier.notifications).toEqual([
      { method: "playerKicked", pin: "123456", playerId: "p1" },
      { method: "lobbyChanged", pin: "123456", phase: "lobby" },
    ]);
  });

  it("rechaza si la sala no existe, está cerrada o pertenece a otro anfitrión", async () => {
    const { service, rooms } = await setup(withPlayer(makeRoom(), "p1", "Ana"));
    expect((await errorOf(service.kickPlayer("host1", "999999", "p1"))).code).toBe("PIN_NOT_FOUND");
    expect((await errorOf(service.kickPlayer("host2", "123456", "p1"))).code).toBe("NOT_ROOM_HOST");

    await rooms.save({ ...makeRoom(), phase: "closed" });
    expect((await errorOf(service.kickPlayer("host1", "123456", "p1"))).code).toBe("PIN_NOT_FOUND");
  });

  it("rechaza expulsar tras comenzar la partida (FA3)", async () => {
    const { service } = await setup(makeStartedRoom(2));
    expect((await errorOf(service.kickPlayer("host1", "123456", "p1"))).code).toBe("GAME_ALREADY_STARTED");
  });

  it("es idempotente si el jugador ya no está en el lobby y no notifica (FA2, FA4)", async () => {
    const { service, notifier } = await setup(withPlayer(makeRoom(), "p1", "Ana"));
    const room = await service.kickPlayer("host1", "123456", "missing");

    expect(room.players).toHaveLength(1);
    expect(notifier.notifications).toEqual([]);
  });

  it("no notifica si falla al guardar la sala (FA5)", async () => {
    const base = new InMemoryRoomStateStore();
    const failingStore: RoomStateStore = {
      get: (pin) => base.get(pin),
      insertIfAbsent: (room) => base.insertIfAbsent(room),
      save: async () => {
        throw new Error("storage down");
      },
      findOpenByHost: (hostId) => base.findOpenByHost(hostId),
      lookupToken: (token) => base.lookupToken(token),
    };
    const { service, notifier } = await setup(withPlayer(makeRoom(), "p1", "Ana"), failingStore);

    await expect(service.kickPlayer("host1", "123456", "p1")).rejects.toThrow("storage down");
    expect(notifier.notifications).toEqual([]);
    expect(await base.lookupToken("token-p1")).toEqual({
      status: "active",
      pin: "123456",
      playerId: "p1",
      roomCreatedAt: T0,
    });
  });
});

describe("PlayerService.leaveRoom (HU-5.3)", () => {
  it("desvincula al jugador, elimina su token y notifica al anfitrión", async () => {
    const { service, rooms, notifier } = await setup(withPlayer(makeRoom(), "p1", "Ana"));

    await service.leaveRoom("123456", "p1");

    expect((await rooms.get("123456"))?.players).toEqual([]);
    expect(await rooms.lookupToken("token-p1")).toBeNull();
    expect(notifier.notifications).toEqual([{ method: "lobbyChanged", pin: "123456", phase: "lobby" }]);
  });

  it("es idempotente si la sala no existe, cerró o el jugador ya salió (FA2)", async () => {
    const { service, rooms, notifier } = await setup(withPlayer(makeRoom(), "p1", "Ana"));

    await service.leaveRoom("999999", "p1");
    await service.leaveRoom("123456", "missing");
    await rooms.save({ ...makeRoom(), phase: "closed" });
    await service.leaveRoom("123456", "p1");

    expect(notifier.notifications).toEqual([]);
  });

  it("rechaza salir cuando la partida ya comenzó (FA1)", async () => {
    const { service } = await setup(makeStartedRoom(2));
    expect((await errorOf(service.leaveRoom("123456", "p1"))).code).toBe("GAME_ALREADY_STARTED");
  });

  it("no notifica si falla al guardar la sala (FA3)", async () => {
    const base = new InMemoryRoomStateStore();
    const failingStore: RoomStateStore = {
      get: (pin) => base.get(pin),
      insertIfAbsent: (room) => base.insertIfAbsent(room),
      save: async () => {
        throw new Error("storage down");
      },
      findOpenByHost: (hostId) => base.findOpenByHost(hostId),
      lookupToken: (token) => base.lookupToken(token),
    };
    const { service, notifier } = await setup(withPlayer(makeRoom(), "p1", "Ana"), failingStore);

    await expect(service.leaveRoom("123456", "p1")).rejects.toThrow("storage down");
    expect(notifier.notifications).toEqual([]);
  });
});

describe("toPlayerRoomSnapshot", () => {
  it("debe mostrar el apodo aceptado y ningún dato de preguntas en el lobby", () => {
    const room = withPlayer(makeRoom(), "p1", "Ana");

    expect(toPlayerRoomSnapshot(room, playerOf(room, "p1"), T0)).toEqual({
      pin: "123456",
      nickname: "Ana",
      phase: "lobby",
      question: null,
      result: null,
      final: null,
      serverNow: T0,
    });
  });
});
