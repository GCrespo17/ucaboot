import type { Container } from "../../container.js";
import { AppError } from "../../services/errors.js";
import type { JoinOutcome } from "../../services/playerService.js";
import { toPlayerRoomSnapshot } from "../../views/playerViews.js";
import { handle } from "./ack.js";
import { playerRoomName, playersRoomName } from "./roomNames.js";
import { playerAnswerPayload, playerJoinPayload, playerLeavePayload, playerResumePayload } from "./schemas.js";
import type { GameServer, GameSocket } from "./socket.js";

export function registerPlayerHandlers(socket: GameSocket, container: Container, io: GameServer): void {
  socket.on(
    "player:join",
    handle({ logger: container.logger, errorReporter: container.errorReporter, tracer: container.tracer, event: "player:join" }, playerJoinPayload, async (payload) => {
      const ip = socket.data.clientIp;
      container.joinAttempts.assertAllowed(ip);

      let joined: JoinOutcome;
      try {
        joined = await container.playerService.join(payload);
      } catch (error) {
        container.joinAttempts.recordFailure(ip, error);
        throw error;
      }

      return attachPlayerSocket(socket, io, joined, container.clock.now());
    }),
  );

  socket.on(
    "player:resume",
    handle({ logger: container.logger, errorReporter: container.errorReporter, tracer: container.tracer, event: "player:resume" }, playerResumePayload, async ({ token }) => {
      const resumed = await container.playerService.resume(token);
      return attachPlayerSocket(socket, io, resumed, container.clock.now());
    }),
  );

  socket.on(
    "player:leave",
    handle({ logger: container.logger, errorReporter: container.errorReporter, tracer: container.tracer, event: "player:leave" }, playerLeavePayload, async () => {
      const joined = socket.data.player;
      if (!joined) return { left: true as const };

      await container.playerService.leaveRoom(joined.pin, joined.playerId);
      await leavePreviousRooms(socket);
      socket.data.player = null;
      return { left: true as const };
    }),
  );

  socket.on(
    "player:answer",
    handle({ logger: container.logger, errorReporter: container.errorReporter, tracer: container.tracer, event: "player:answer" }, playerAnswerPayload, async ({ questionIndex, optionId }) => {
      // Room and player id come from socket.data (set by player:join / player:resume), never from the payload
      const joined = socket.data.player;
      if (!joined) throw new AppError("NOT_JOINED");

      return container.gameService.submitAnswer({
        pin: joined.pin,
        playerId: joined.playerId,
        questionIndex,
        optionId,
      });
    }),
  );
}

async function attachPlayerSocket(
  socket: GameSocket,
  io: GameServer,
  outcome: JoinOutcome,
  now: number,
) {
  const { room, player } = outcome;
  await leavePreviousRooms(socket);
  await evictPreviousPlayerSockets(io, socket.id, room.pin, player.id);
  socket.data.player = { pin: room.pin, playerId: player.id };
  await socket.join([playersRoomName(room.pin), playerRoomName(player.id)]);

  return {
    token: player.token,
    playerId: player.id,
    nickname: player.nickname,
    room: toPlayerRoomSnapshot(room, player, now),
  };
}

// HU-10.1 FA4: only the most recent socket presenting a player's token stays subscribed
async function evictPreviousPlayerSockets(
  io: GameServer,
  currentSocketId: string,
  pin: string,
  playerId: string,
): Promise<void> {
  const existing = await io.in(playerRoomName(playerId)).fetchSockets();
  for (const oldSocket of existing) {
    if (oldSocket.id === currentSocketId) continue;
    // Mutating RemoteSocket.data only persists on the in-memory single-node adapter
    oldSocket.data.player = null;
    oldSocket.leave(playersRoomName(pin));
    oldSocket.leave(playerRoomName(playerId));
  }
}

async function leavePreviousRooms(socket: GameSocket): Promise<void> {
  const previous = socket.data.player;
  if (!previous) return;
  await socket.leave(playersRoomName(previous.pin));
  await socket.leave(playerRoomName(previous.playerId));
}
