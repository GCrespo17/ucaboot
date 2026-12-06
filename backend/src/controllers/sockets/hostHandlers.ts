import type { Container } from "../../container.js";
import { AppError } from "../../services/errors.js";
import { toHostRoomSnapshot } from "../../views/hostViews.js";
import { handle } from "./ack.js";
import { hostRoomName } from "./roomNames.js";
import { hostClosePayload, hostKickPayload, hostNextPayload, hostStartPayload, hostWatchPayload } from "./schemas.js";
import type { GameSocket } from "./socket.js";

export function registerHostHandlers(socket: GameSocket, container: Container): void {
  socket.on(
    "host:watch",
    handle(container.logger, hostWatchPayload, async ({ pin }) => {
      // The host id comes from the handshake, never from the payload
      const hostId = socket.data.hostId;
      if (!hostId) throw new AppError("UNAUTHORIZED");

      const room = await container.roomService.getHostRoom(hostId, pin);
      await socket.join(hostRoomName(pin));
      return toHostRoomSnapshot(room, container.clock.now());
    }),
  );

  socket.on(
    "host:kick",
    handle(container.logger, hostKickPayload, async ({ pin, playerId }) => {
      const hostId = socket.data.hostId;
      if (!hostId) throw new AppError("UNAUTHORIZED");

      const room = await container.playerService.kickPlayer(hostId, pin, playerId);
      return toHostRoomSnapshot(room, container.clock.now());
    }),
  );

  socket.on(
    "host:close",
    handle(container.logger, hostClosePayload, async ({ pin }) => {
      const hostId = socket.data.hostId;
      if (!hostId) throw new AppError("UNAUTHORIZED");

      await container.roomService.closeRoom(hostId, pin);
      return { closed: true as const };
    }),
  );

  socket.on(
    "host:start",
    handle(container.logger, hostStartPayload, async ({ pin }) => {
      const hostId = socket.data.hostId;
      if (!hostId) throw new AppError("UNAUTHORIZED");

      const room = await container.gameService.startGame(hostId, pin);
      return toHostRoomSnapshot(room, container.clock.now());
    }),
  );

  socket.on(
    "host:next",
    handle(container.logger, hostNextPayload, async ({ pin, questionIndex }) => {
      const hostId = socket.data.hostId;
      if (!hostId) throw new AppError("UNAUTHORIZED");

      const room = await container.gameService.nextQuestion(hostId, pin, questionIndex);
      return toHostRoomSnapshot(room, container.clock.now());
    }),
  );
}
