import type { Container } from "../../container.js";
import { AppError } from "../../services/errors.js";
import { toHostRoomSnapshot } from "../../views/hostViews.js";
import { handle } from "./ack.js";
import { hostRoomName } from "./roomNames.js";
import { hostClosePayload, hostKickPayload, hostNextPayload, hostStartPayload, hostWatchPayload } from "./schemas.js";
import type { GameSocket } from "./socket.js";

export function registerHostHandlers(socket: GameSocket, container: Container): void {
  const watchedPins = new Set<string>();

  socket.on(
    "host:watch",
    handle({ logger: container.logger, errorReporter: container.errorReporter, tracer: container.tracer, event: "host:watch" }, hostWatchPayload, async ({ pin }) => {
      // The host id comes from the handshake, never from the payload
      const hostId = socket.data.hostId;
      if (!hostId) throw new AppError("UNAUTHORIZED");

      const room = await container.roomService.getHostRoom(hostId, pin);
      await socket.join(hostRoomName(pin));
      watchedPins.add(pin);
      container.gameService.onHostConnected(pin);
      return toHostRoomSnapshot(room, container.clock.now());
    }),
  );

  socket.on(
    "host:kick",
    handle({ logger: container.logger, errorReporter: container.errorReporter, tracer: container.tracer, event: "host:kick" }, hostKickPayload, async ({ pin, playerId }) => {
      const hostId = socket.data.hostId;
      if (!hostId) throw new AppError("UNAUTHORIZED");

      const room = await container.playerService.kickPlayer(hostId, pin, playerId);
      return toHostRoomSnapshot(room, container.clock.now());
    }),
  );

  socket.on(
    "host:close",
    handle({ logger: container.logger, errorReporter: container.errorReporter, tracer: container.tracer, event: "host:close" }, hostClosePayload, async ({ pin }) => {
      const hostId = socket.data.hostId;
      if (!hostId) throw new AppError("UNAUTHORIZED");

      await container.roomService.closeRoom(hostId, pin);
      container.gameService.cancelHostAbsence(pin);
      watchedPins.delete(pin);
      return { closed: true as const };
    }),
  );

  socket.on(
    "host:start",
    handle({ logger: container.logger, errorReporter: container.errorReporter, tracer: container.tracer, event: "host:start" }, hostStartPayload, async ({ pin }) => {
      const hostId = socket.data.hostId;
      if (!hostId) throw new AppError("UNAUTHORIZED");

      const room = await container.gameService.startGame(hostId, pin);
      return toHostRoomSnapshot(room, container.clock.now());
    }),
  );

  socket.on(
    "host:next",
    handle({ logger: container.logger, errorReporter: container.errorReporter, tracer: container.tracer, event: "host:next" }, hostNextPayload, async ({ pin, questionIndex }) => {
      const hostId = socket.data.hostId;
      if (!hostId) throw new AppError("UNAUTHORIZED");

      const room = await container.gameService.nextQuestion(hostId, pin, questionIndex);
      return toHostRoomSnapshot(room, container.clock.now());
    }),
  );

  socket.on("disconnect", () => {
    if (!socket.data.hostId || watchedPins.size === 0) return;
    for (const pin of watchedPins) {
      void container.tracer.trace(
        {
          name: "socket disconnect",
          op: "websocket.server",
          attributes: {
            "messaging.system": "socket.io",
            "messaging.destination.name": "disconnect",
          },
          root: true,
        },
        async (span) => {
          try {
            await container.gameService.onHostDisconnected(pin);
          } catch (error) {
            span.setError("internal_error");
            container.logger.error("failed to handle host disconnect", {
              pin,
              error: error instanceof Error ? error.message : String(error),
            });
            container.errorReporter.captureException(error, {
              tags: { transport: "socket", event: "disconnect" },
            });
          }
        },
      );
    }
    watchedPins.clear();
  });
}
