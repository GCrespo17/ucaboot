import { describe, expect, it } from "vitest";
import type { Container } from "../../src/container.js";
import { registerHostHandlers } from "../../src/controllers/sockets/hostHandlers.js";
import { registerPlayerHandlers } from "../../src/controllers/sockets/playerHandlers.js";
import { JoinAttempts } from "../../src/controllers/sockets/joinAttempts.js";
import { SocketHostPresence } from "../../src/controllers/sockets/socketHostPresence.js";
import type { GameServer, GameSocket } from "../../src/controllers/sockets/socket.js";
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
import { FakeClock, ManualScheduler, RecordingErrorReporter, RecordingHistory, RecordingNotifier, RecordingTracer, SequenceIdGenerator, SilentLogger } from "../services/fakes.js";

type Handler = (payload: unknown, ack?: (response: Ack<unknown>) => void) => Promise<void> | void;

let nextSocketId = 0;

function createFakeIo() {
  const rooms = new Map<string, Set<FakeSocketHandle>>();

  function addToRoom(room: string, handle: FakeSocketHandle) {
    let members = rooms.get(room);
    if (!members) {
      members = new Set();
      rooms.set(room, members);
    }
    members.add(handle);
  }

  function removeFromRoom(room: string, handle: FakeSocketHandle) {
    rooms.get(room)?.delete(handle);
  }

  const io = {
    in(room: string) {
      return {
        async fetchSockets() {
          return [...(rooms.get(room) ?? [])].map((handle) => handle.socket);
        },
      };
    },
  } as unknown as GameServer;

  return { io, rooms, addToRoom, removeFromRoom };
}

type FakeIo = ReturnType<typeof createFakeIo>;

interface FakeSocketHandle {
  socket: GameSocket;
  joinedRooms: string[];
  leftRooms: string[];
  invoke: <T>(event: string, payload: unknown) => Promise<Ack<T>>;
  disconnect: () => void;
}

function createFakeSocket(data: Partial<SocketData> = {}, fakeIo?: FakeIo): FakeSocketHandle {
  const id = `socket-${++nextSocketId}`;
  const handlers = new Map<string, Handler>();
  const joinedRooms: string[] = [];
  const leftRooms: string[] = [];
  const currentRooms = new Set<string>();
  const socketData: SocketData = {
    hostId: data.hostId ?? null,
    player: data.player ?? null,
    clientIp: data.clientIp ?? "127.0.0.1",
  };
  const handle: FakeSocketHandle = {
    socket: null as unknown as GameSocket,
    joinedRooms,
    leftRooms,
    invoke,
    disconnect,
  };
  const socket = {
    id,
    data: socketData,
    on(event: string, handler: Handler) {
      handlers.set(event, handler);
    },
    async join(room: string | string[]) {
      for (const name of Array.isArray(room) ? room : [room]) {
        joinedRooms.push(name);
        currentRooms.add(name);
        fakeIo?.addToRoom(name, handle);
      }
    },
    async leave(room: string) {
      leftRooms.push(room);
      currentRooms.delete(room);
      fakeIo?.removeFromRoom(room, handle);
    },
  } as unknown as GameSocket;
  handle.socket = socket;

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

  function disconnect(): void {
    for (const room of [...currentRooms]) {
      fakeIo?.removeFromRoom(room, handle);
    }
    currentRooms.clear();
    const handler = handlers.get("disconnect");
    if (handler) void handler(undefined);
  }

  return handle;
}

function buildTestContainer() {
  const fakeIo = createFakeIo();
  const clock = new FakeClock(T0);
  const logger = new SilentLogger();
  const errorReporter = new RecordingErrorReporter();
  const tracer = new RecordingTracer();
  const ids = new SequenceIdGenerator();
  const lock = new InMemoryRoomLock();
  const scheduler = new ManualScheduler();
  const rooms = new InMemoryRoomStateStore();
  const notifier = new RecordingNotifier();
  const hostPresence = new SocketHostPresence(fakeIo.io);
  const quizzes = new InMemoryQuizRepository([]);
  const roomService = new RoomService({ quizzes, rooms, lock, clock, ids, notifier });
  const playerService = new PlayerService({ rooms, lock, clock, ids, notifier });
  const gameService = new GameService({
    rooms,
    lock,
    clock,
    scheduler,
    notifier,
    hostPresence,
    history: new RecordingHistory(),
    logger,
  });
  const joinAttempts = new JoinAttempts(new FixedWindowLimiter({ limit: 30, windowMs: 60_000, clock }));

  const container = {
    clock,
    logger,
    errorReporter,
    tracer,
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

  return { container, fakeIo, clock, rooms, scheduler, notifier, errorReporter, tracer };
}

describe("socket handlers (HU-6.1 FA4 & HU-6.2)", () => {
  it("mantiene la ronda activa sin anfitrión conectado y permite retomar la proyección con host:watch (HU-6.1 FA4)", async () => {
    const { container, fakeIo, clock, rooms } = buildTestContainer();
    await rooms.insertIfAbsent(makeStartedRoom(2));

    // Player answers while no host socket is connected
    const playerSocket = createFakeSocket({ player: { pin: "123456", playerId: "p1" } }, fakeIo);
    registerPlayerHandlers(playerSocket.socket, container, fakeIo.io);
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
    const { container, fakeIo, rooms } = buildTestContainer();
    await rooms.insertIfAbsent(makeStartedRoom(2));

    const socket = createFakeSocket({ player: null }, fakeIo);
    registerPlayerHandlers(socket.socket, container, fakeIo.io);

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
    const { container, fakeIo, clock, rooms } = buildTestContainer();
    await rooms.insertIfAbsent(makeLobby(0));

    const playerSocket = createFakeSocket({}, fakeIo);
    registerPlayerHandlers(playerSocket.socket, container, fakeIo.io);
    const joinAck = await playerSocket.invoke<PlayerJoinResult>("player:join", {
      pin: "123456",
      nickname: "Ana",
    });
    if (!joinAck.ok) throw new Error("expected join ok");

    await container.gameService.startGame("host1", "123456");
    clock.set(T0 + 2_000);
    await playerSocket.invoke<PlayerAnswerAck>("player:answer", { questionIndex: 0, optionId: "a" });

    // Reconnect on a fresh socket with the player token while the room is in reveal
    const reconnectedSocket = createFakeSocket({}, fakeIo);
    registerPlayerHandlers(reconnectedSocket.socket, container, fakeIo.io);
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
    const { container, fakeIo, clock, rooms } = buildTestContainer();
    await rooms.insertIfAbsent(makeLobby(0));

    const hostSocket = createFakeSocket({ hostId: "host1" }, fakeIo);
    registerHostHandlers(hostSocket.socket, container);
    const playerSocket = createFakeSocket({}, fakeIo);
    registerPlayerHandlers(playerSocket.socket, container, fakeIo.io);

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
      endReason: "completed",
    });

    // Player reconnects after game finished and sees their final rank and score (HU-8.3 FA1/FA2)
    const reconnectedPlayer = createFakeSocket({}, fakeIo);
    registerPlayerHandlers(reconnectedPlayer.socket, container, fakeIo.io);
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
      endReason: "completed",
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
    const { container, fakeIo, rooms, notifier } = buildTestContainer();
    await rooms.insertIfAbsent(makeLobby(0));

    const playerSocket = createFakeSocket({}, fakeIo);
    registerPlayerHandlers(playerSocket.socket, container, fakeIo.io);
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

  it("reconecta con player:resume y desplaza el socket previo del mismo participante (HU-10.1 FA4)", async () => {
    const { container, fakeIo, rooms } = buildTestContainer();
    await rooms.insertIfAbsent(makeLobby(0));

    const firstSocket = createFakeSocket({}, fakeIo);
    registerPlayerHandlers(firstSocket.socket, container, fakeIo.io);
    const joinAck = await firstSocket.invoke<PlayerJoinResult>("player:join", {
      pin: "123456",
      nickname: "Ana",
    });
    if (!joinAck.ok) throw new Error("expected join ok");

    const secondSocket = createFakeSocket({}, fakeIo);
    registerPlayerHandlers(secondSocket.socket, container, fakeIo.io);
    const resumeAck = await secondSocket.invoke<PlayerJoinResult>("player:resume", {
      token: joinAck.data.token,
    });

    expect(resumeAck.ok).toBe(true);
    if (!resumeAck.ok) throw new Error("expected resume ok");
    expect(resumeAck.data.playerId).toBe(joinAck.data.playerId);
    expect(firstSocket.socket.data.player).toBeNull();
    expect(firstSocket.leftRooms).toEqual(["pin:123456:players", `player:${joinAck.data.playerId}`]);
    expect(secondSocket.joinedRooms).toEqual(["pin:123456:players", `player:${joinAck.data.playerId}`]);
  });

  it("programa ausencia al desconectar el último socket del anfitrión y la cancela al volver con host:watch (HU-10.2)", async () => {
    const { container, fakeIo, rooms, scheduler } = buildTestContainer();
    await rooms.insertIfAbsent(makeLobby(1));

    const hostTab1 = createFakeSocket({ hostId: "host1" }, fakeIo);
    const hostTab2 = createFakeSocket({ hostId: "host1" }, fakeIo);
    registerHostHandlers(hostTab1.socket, container);
    registerHostHandlers(hostTab2.socket, container);

    await hostTab1.invoke<HostRoomSnapshot>("host:watch", { pin: "123456" });
    await hostTab2.invoke<HostRoomSnapshot>("host:watch", { pin: "123456" });

    // First tab disconnects while second tab is still watching -> no absence timer
    hostTab1.disconnect();
    await Promise.resolve();
    expect(scheduler.has("hostAbsence:123456")).toBe(false);

    // Second tab disconnects -> 15-min timer is scheduled
    hostTab2.disconnect();
    await new Promise((resolve) => setImmediate(resolve));
    expect(scheduler.has("hostAbsence:123456")).toBe(true);

    // Host reconnects -> timer is cancelled
    const hostTab3 = createFakeSocket({ hostId: "host1" }, fakeIo);
    registerHostHandlers(hostTab3.socket, container);
    await hostTab3.invoke<HostRoomSnapshot>("host:watch", { pin: "123456" });
    expect(scheduler.has("hostAbsence:123456")).toBe(false);
  });

  it("no reporta errores esperados de validación ni AppError en sockets, pero sí excepciones inesperadas", async () => {
    const { container, fakeIo, rooms, errorReporter } = buildTestContainer();

    const hostSocket = createFakeSocket({ hostId: "host1" }, fakeIo);
    registerHostHandlers(hostSocket.socket, container);

    // Invalid payload -> VALIDATION_ERROR, not reported
    const invalidAck = await hostSocket.invoke<HostRoomSnapshot>("host:watch", { pin: 123 });
    expect(invalidAck.ok).toBe(false);

    // Non-existent room -> AppError ROOM_NOT_FOUND, not reported
    const notFoundAck = await hostSocket.invoke<HostRoomSnapshot>("host:watch", { pin: "999999" });
    expect(notFoundAck.ok).toBe(false);
    expect(errorReporter.captured).toHaveLength(0);

    // Unexpected error inside store -> INTERNAL ack and reported with socket event tag
    rooms.get = async () => {
      throw new Error("redis connection lost");
    };
    const internalAck = await hostSocket.invoke<HostRoomSnapshot>("host:watch", { pin: "123456" });
    expect(internalAck).toEqual({ ok: false, error: { code: "INTERNAL", message: "Unexpected error" } });
    expect(errorReporter.captured).toHaveLength(1);
    expect(errorReporter.captured[0]?.context).toEqual({
      tags: { transport: "socket", event: "host:watch" },
    });
  });

  it("registra un span raíz por evento de Socket.IO en el Tracer y marca error solo en INTERNAL", async () => {
    const { container, fakeIo, rooms, tracer } = buildTestContainer();
    await rooms.insertIfAbsent(makeLobby(0));

    const hostSocket = createFakeSocket({ hostId: "host1" }, fakeIo);
    registerHostHandlers(hostSocket.socket, container);

    const okAck = await hostSocket.invoke<HostRoomSnapshot>("host:watch", { pin: "123456" });
    expect(okAck.ok).toBe(true);

    // AppError does not mark the span as internal error
    const appErrorAck = await hostSocket.invoke<HostRoomSnapshot>("host:watch", { pin: "999999" });
    expect(appErrorAck.ok).toBe(false);

    // Unexpected error marks span as error
    rooms.get = async () => {
      throw new Error("redis failure");
    };
    const internalAck = await hostSocket.invoke<HostRoomSnapshot>("host:watch", { pin: "123456" });
    expect(internalAck.ok).toBe(false);

    expect(tracer.spans).toEqual([
      {
        name: "socket host:watch",
        op: "websocket.server",
        attributes: {
          "messaging.system": "socket.io",
          "messaging.destination.name": "host:watch",
        },
        root: true,
      },
      {
        name: "socket host:watch",
        op: "websocket.server",
        attributes: {
          "messaging.system": "socket.io",
          "messaging.destination.name": "host:watch",
        },
        root: true,
      },
      {
        name: "socket host:watch",
        op: "websocket.server",
        attributes: {
          "messaging.system": "socket.io",
          "messaging.destination.name": "host:watch",
        },
        root: true,
        errorMessage: "internal_error",
      },
    ]);
  });

  it("correlaciona errores de disconnect dentro del span y marca error", async () => {
    const { container, fakeIo, rooms, tracer, errorReporter } = buildTestContainer();
    await rooms.insertIfAbsent(makeLobby(1));

    const hostSocket = createFakeSocket({ hostId: "host1" }, fakeIo);
    registerHostHandlers(hostSocket.socket, container);
    await hostSocket.invoke<HostRoomSnapshot>("host:watch", { pin: "123456" });

    container.gameService.onHostDisconnected = async () => {
      throw new Error("disconnect failure");
    };
    hostSocket.disconnect();
    await new Promise((resolve) => setImmediate(resolve));

    const disconnectSpan = tracer.spans.find((span) => span.name === "socket disconnect");
    expect(disconnectSpan).toEqual({
      name: "socket disconnect",
      op: "websocket.server",
      attributes: {
        "messaging.system": "socket.io",
        "messaging.destination.name": "disconnect",
      },
      root: true,
      errorMessage: "internal_error",
    });
    expect(errorReporter.captured).toHaveLength(1);
    expect(errorReporter.captured[0]?.context).toEqual({
      tags: { transport: "socket", event: "disconnect" },
    });
  });
});
