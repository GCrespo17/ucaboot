import { describe, expect, it } from "vitest";
import type { Container } from "../../src/container.js";
import { registerHostHandlers } from "../../src/controllers/sockets/hostHandlers.js";
import { registerPlayerHandlers } from "../../src/controllers/sockets/playerHandlers.js";
import { JoinAttempts } from "../../src/controllers/sockets/joinAttempts.js";
import type { GameSocket } from "../../src/controllers/sockets/socket.js";
import { FixedWindowLimiter } from "../../src/infra/rateLimit/fixedWindowLimiter.js";
import { InMemoryQuizRepository } from "../../src/infra/repositories/inMemoryQuizRepository.js";
import { InMemoryRoomLock } from "../../src/infra/state/inMemoryRoomLock.js";
import { InMemoryRoomStateStore } from "../../src/infra/state/inMemoryRoomStateStore.js";
import { GameService } from "../../src/services/gameService.js";
import { PlayerService } from "../../src/services/playerService.js";
import { RoomService } from "../../src/services/roomService.js";
import type {
  Ack,
  HostCloseAck,
  HostRoomSnapshot,
  PlayerAnswerAck,
  PlayerJoinResult,
  PlayerLeaveAck,
  SocketData,
} from "../../src/views/events.js";
import { T0, makeLobby, makeStartedRoom } from "../domain/fixtures.js";
import { FakeClock, ManualScheduler, RecordingHistory, RecordingNotifier, SequenceIdGenerator, SilentLogger } from "../services/fakes.js";

type Handler = (payload: unknown, ack?: (response: Ack<unknown>) => void) => Promise<void> | void;

function createFakeSocket(data: Partial<SocketData> = {}) {
  const handlers = new Map<string, Handler>();
  const joinedRooms: string[] = [];
  const leftRooms: string[] = [];
  const socketData: SocketData = {
    hostId: data.hostId ?? null,
    player: data.player ?? null,
    clientIp: data.clientIp ?? "127.0.0.1",
  };
  const socket = {
    data: socketData,
    on(event: string, handler: Handler) {
      handlers.set(event, handler);
    },
    async join(room: string | string[]) {
      joinedRooms.push(...(Array.isArray(room) ? room : [room]));
    },
    async leave(room: string) {
      leftRooms.push(room);
    },
  } as unknown as GameSocket;

  async function invoke<T>(event: string, payload: unknown): Promise<Ack<T>> {
    const handler = handlers.get(event);
    if (!handler) throw new Error(`No handler registered for ${event}`);
    let response: Ack<T> | undefined;
    await handler(payload, (ack) => {
      response = ack as Ack<T>;
    });
    if (!response) throw new Error(`Handler for ${event} did not call ack`);
    return response;
  }

  return { socket, joinedRooms, leftRooms, invoke };
}

function buildTestContainer() {
  const clock = new FakeClock(T0);
  const logger = new SilentLogger();
  const ids = new SequenceIdGenerator();
  const lock = new InMemoryRoomLock();
  const scheduler = new ManualScheduler();
  const rooms = new InMemoryRoomStateStore();
  const notifier = new RecordingNotifier();
  const quizzes = new InMemoryQuizRepository([]);
  const roomService = new RoomService({ quizzes, rooms, lock, clock, ids, notifier });
  const playerService = new PlayerService({ rooms, lock, clock, ids, notifier });
  const gameService = new GameService({ rooms, lock, clock, scheduler, notifier, history: new RecordingHistory(), logger });
  const joinAttempts = new JoinAttempts(new FixedWindowLimiter({ limit: 30, windowMs: 60_000, clock }));

  const container = {
    clock,
    logger,
    ids,
    lock,
    scheduler,
    quizzes,
    rooms,
    roomService,
    playerService,
    gameService,
    joinAttempts,
  } as unknown as Container;

  return { container, clock, rooms, scheduler, notifier };
}

describe("socket handlers (HU-6.1 FA4 & HU-6.2)", () => {
  it("mantiene la ronda activa sin anfitrión conectado y permite retomar la proyección con host:watch (HU-6.1 FA4)", async () => {
    const { container, clock, rooms } = buildTestContainer();
    await rooms.insertIfAbsent(makeStartedRoom(2));

    // Player answers while no host socket is connected
    const playerSocket = createFakeSocket({ player: { pin: "123456", playerId: "p1" } });
    registerPlayerHandlers(playerSocket.socket, container);
    clock.set(T0 + 3_000);
    const answerAck = await playerSocket.invoke<PlayerAnswerAck>("player:answer", {
      questionIndex: 0,
      optionId: "a",
    });
    expect(answerAck).toEqual({ ok: true, data: { questionIndex: 0, optionId: "a" } });

    // Host reconnects on a new socket and resumes with host:watch
    const hostSocket = createFakeSocket({ hostId: "host1" });
    registerHostHandlers(hostSocket.socket, container);
    clock.set(T0 + 5_000);
    const watchAck = await hostSocket.invoke<HostRoomSnapshot>("host:watch", { pin: "123456" });

    expect(hostSocket.joinedRooms).toEqual(["pin:123456:host"]);
    expect(watchAck.ok).toBe(true);
    if (!watchAck.ok) throw new Error("expected ok");
    expect(watchAck.data.phase).toBe("question");
    expect(watchAck.data.question).toMatchObject({
      questionIndex: 0,
      closesAt: T0 + 10_000,
      serverNow: T0 + 5_000,
      answeredCount: 1,
      rosterSize: 2,
    });
  });

  it("rechaza host:start sin autenticación en el handshake con UNAUTHORIZED", async () => {
    const { container, rooms } = buildTestContainer();
    await rooms.insertIfAbsent(makeLobby(1));

    const socket = createFakeSocket({ hostId: null });
    registerHostHandlers(socket.socket, container);

    const ack = await socket.invoke<HostRoomSnapshot>("host:start", { pin: "123456" });
    expect(ack).toMatchObject({ ok: false, error: { code: "UNAUTHORIZED" } });
  });

  it("rechaza player:answer desde un socket que no se unió con NOT_JOINED (HU-6.2 FA4)", async () => {
    const { container, rooms } = buildTestContainer();
    await rooms.insertIfAbsent(makeStartedRoom(2));

    const socket = createFakeSocket({ player: null });
    registerPlayerHandlers(socket.socket, container);

    const ack = await socket.invoke<PlayerAnswerAck>("player:answer", {
      questionIndex: 0,
      optionId: "a",
    });
    expect(ack).toMatchObject({ ok: false, error: { code: "NOT_JOINED" } });
  });

  it("cierra la ronda aunque el anfitrión esté desconectado y muestra reveal al reconectar (HU-6.3 FA4)", async () => {
    const { container, clock, rooms, scheduler } = buildTestContainer();
    await rooms.insertIfAbsent(makeLobby(1));

    const initialHost = createFakeSocket({ hostId: "host1" });
    registerHostHandlers(initialHost.socket, container);
    const startAck = await initialHost.invoke<HostRoomSnapshot>("host:start", { pin: "123456" });
    expect(startAck.ok).toBe(true);

    // Timer expires with no host connected
    clock.set(T0 + 10_000);
    await scheduler.runDue(clock.now());

    // Host reconnects on a new socket
    const reconnectedHost = createFakeSocket({ hostId: "host1" });
    registerHostHandlers(reconnectedHost.socket, container);
    const watchAck = await reconnectedHost.invoke<HostRoomSnapshot>("host:watch", { pin: "123456" });

    expect(watchAck.ok).toBe(true);
    if (!watchAck.ok) throw new Error("expected ok");
    expect(watchAck.data.phase).toBe("reveal");
    expect(watchAck.data.question).toBeNull();
    expect(watchAck.data.reveal).toMatchObject({
      questionIndex: 0,
      noAnswerCount: 1,
      rosterSize: 1,
    });
  });

  it("permite al participante reconectarse durante la revelación y ver su resultado (HU-7.2 FA2/FA3)", async () => {
    const { container, clock, rooms } = buildTestContainer();
    await rooms.insertIfAbsent(makeLobby(0));

    const playerSocket = createFakeSocket();
    registerPlayerHandlers(playerSocket.socket, container);
    const joinAck = await playerSocket.invoke<PlayerJoinResult>("player:join", {
      pin: "123456",
      nickname: "Ana",
    });
    if (!joinAck.ok) throw new Error("expected join ok");

    await container.gameService.startGame("host1", "123456");
    clock.set(T0 + 2_000);
    await playerSocket.invoke<PlayerAnswerAck>("player:answer", { questionIndex: 0, optionId: "a" });

    // Reconnect on a fresh socket with the player token while the room is in reveal
    const reconnectedSocket = createFakeSocket();
    registerPlayerHandlers(reconnectedSocket.socket, container);
    const resumeAck = await reconnectedSocket.invoke<PlayerJoinResult>("player:join", {
      pin: "123456",
      nickname: "Ana",
      token: joinAck.data.token,
    });

    expect(resumeAck.ok).toBe(true);
    if (!resumeAck.ok) throw new Error("expected resume ok");
    expect(resumeAck.data.room.phase).toBe("reveal");
    expect(resumeAck.data.room.question).toBeNull();
    expect(resumeAck.data.room.result).toEqual({
      questionIndex: 0,
      outcome: "correct",
      isCorrect: true,
      scoreGained: 800,
      totalScore: 800,
      rank: 1,
    });
  });

  it("rechaza host:next sin autenticación con UNAUTHORIZED", async () => {
    const { container, rooms } = buildTestContainer();
    await rooms.insertIfAbsent(makeLobby(1));

    const socket = createFakeSocket({ hostId: null });
    registerHostHandlers(socket.socket, container);

    const ack = await socket.invoke<HostRoomSnapshot>("host:next", { pin: "123456", questionIndex: 0 });
    expect(ack).toMatchObject({ ok: false, error: { code: "UNAUTHORIZED" } });
  });

  it("completa una partida hasta final y entrega FinalView y PlayerFinalResult al reconectar (HU-7.4 & HU-8.3)", async () => {
    const { container, clock, rooms } = buildTestContainer();
    await rooms.insertIfAbsent(makeLobby(0));

    const hostSocket = createFakeSocket({ hostId: "host1" });
    registerHostHandlers(hostSocket.socket, container);
    const playerSocket = createFakeSocket();
    registerPlayerHandlers(playerSocket.socket, container);

    const joinAck = await playerSocket.invoke<PlayerJoinResult>("player:join", {
      pin: "123456",
      nickname: "Ana",
    });
    if (!joinAck.ok) throw new Error("expected join ok");

    await hostSocket.invoke<HostRoomSnapshot>("host:start", { pin: "123456" });
    clock.set(T0 + 2_000);
    await playerSocket.invoke<PlayerAnswerAck>("player:answer", { questionIndex: 0, optionId: "a" });

    clock.set(T0 + 12_000);
    const q1Ack = await hostSocket.invoke<HostRoomSnapshot>("host:next", { pin: "123456", questionIndex: 0 });
    expect(q1Ack.ok).toBe(true);
    if (!q1Ack.ok) throw new Error("expected q1 ok");
    expect(q1Ack.data.phase).toBe("question");
    expect(q1Ack.data.question?.questionIndex).toBe(1);

    clock.set(T0 + 15_000);
    await playerSocket.invoke<PlayerAnswerAck>("player:answer", { questionIndex: 1, optionId: "a" });

    clock.set(T0 + 28_000);
    const finalAck = await hostSocket.invoke<HostRoomSnapshot>("host:next", { pin: "123456", questionIndex: 1 });
    expect(finalAck.ok).toBe(true);
    if (!finalAck.ok) throw new Error("expected final ok");
    expect(finalAck.data.phase).toBe("final");
    expect(finalAck.data.final).toEqual({
      standings: [
        {
          rank: 1,
          playerId: joinAck.data.playerId,
          nickname: "Ana",
          totalScore: 1500,
          correctCount: 2,
          avgResponseSeconds: 2.5,
        },
      ],
      totalPlayers: 1,
    });

    // Player reconnects after game finished and sees their final rank and score (HU-8.3 FA1/FA2)
    const reconnectedPlayer = createFakeSocket();
    registerPlayerHandlers(reconnectedPlayer.socket, container);
    const resumeAck = await reconnectedPlayer.invoke<PlayerJoinResult>("player:join", {
      pin: "123456",
      nickname: "Ana",
      token: joinAck.data.token,
    });
    expect(resumeAck.ok).toBe(true);
    if (!resumeAck.ok) throw new Error("expected resume ok");
    expect(resumeAck.data.room.phase).toBe("final");
    expect(resumeAck.data.room.final).toEqual({
      nickname: "Ana",
      totalScore: 1500,
      finalRank: 1,
      totalPlayers: 1,
    });
  });

  it("permite al anfitrión expulsar a un participante del lobby con host:kick (HU-4.5)", async () => {
    const { container, rooms, notifier } = buildTestContainer();
    await rooms.insertIfAbsent(makeLobby(2));

    const hostSocket = createFakeSocket({ hostId: "host1" });
    registerHostHandlers(hostSocket.socket, container);
    const ack = await hostSocket.invoke<HostRoomSnapshot>("host:kick", { pin: "123456", playerId: "p1" });

    expect(ack.ok).toBe(true);
    if (!ack.ok) throw new Error("expected ok");
    expect(ack.data.players).toEqual([{ playerId: "p2", nickname: "Player2" }]);
    expect(notifier.notifications).toEqual([
      { method: "playerKicked", pin: "123456", playerId: "p1" },
      { method: "lobbyChanged", pin: "123456", phase: "lobby" },
    ]);

    const unauthSocket = createFakeSocket({ hostId: null });
    registerHostHandlers(unauthSocket.socket, container);
    expect(await unauthSocket.invoke<HostRoomSnapshot>("host:kick", { pin: "123456", playerId: "p2" })).toMatchObject({
      ok: false,
      error: { code: "UNAUTHORIZED" },
    });
  });

  it("permite al anfitrión cerrar el lobby con host:close (HU-4.7)", async () => {
    const { container, rooms, notifier } = buildTestContainer();
    await rooms.insertIfAbsent(makeLobby(2));

    const hostSocket = createFakeSocket({ hostId: "host1" });
    registerHostHandlers(hostSocket.socket, container);
    const ack = await hostSocket.invoke<HostCloseAck>("host:close", { pin: "123456" });

    expect(ack).toEqual({ ok: true, data: { closed: true } });
    expect((await rooms.get("123456"))?.phase).toBe("closed");
    expect(notifier.notifications).toEqual([{ method: "roomClosed", pin: "123456", reason: "hostClosed" }]);

    const unauthSocket = createFakeSocket({ hostId: null });
    registerHostHandlers(unauthSocket.socket, container);
    expect(await unauthSocket.invoke<HostCloseAck>("host:close", { pin: "123456" })).toMatchObject({
      ok: false,
      error: { code: "UNAUTHORIZED" },
    });
  });

  it("permite al participante abandonar el lobby con player:leave y es idempotente sin unión (HU-5.3)", async () => {
    const { container, rooms, notifier } = buildTestContainer();
    await rooms.insertIfAbsent(makeLobby(0));

    const playerSocket = createFakeSocket();
    registerPlayerHandlers(playerSocket.socket, container);
    const joinAck = await playerSocket.invoke<PlayerJoinResult>("player:join", {
      pin: "123456",
      nickname: "Ana",
    });
    if (!joinAck.ok) throw new Error("expected join ok");

    const leaveAck = await playerSocket.invoke<PlayerLeaveAck>("player:leave", {});
    expect(leaveAck).toEqual({ ok: true, data: { left: true } });
    expect(playerSocket.socket.data.player).toBeNull();
    expect(playerSocket.leftRooms).toEqual(["pin:123456:players", `player:${joinAck.data.playerId}`]);
    expect((await rooms.get("123456"))?.players).toEqual([]);
    expect(notifier.notifications).toHaveLength(2);

    // Calling player:leave again without an active membership is idempotent (HU-5.3 FA2)
    const secondAck = await playerSocket.invoke<PlayerLeaveAck>("player:leave", {});
    expect(secondAck).toEqual({ ok: true, data: { left: true } });
  });
});
