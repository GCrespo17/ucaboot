import type { Player } from "../domain/game/model/player.js";
import type { Room } from "../domain/game/model/room.js";
import * as lobby from "../domain/game/lobby.js";
import { isPinFormat } from "../domain/game/pin.js";
import type { Clock } from "../domain/ports/Clock.js";
import type { GameNotifier } from "../domain/ports/GameNotifier.js";
import type { IdGenerator } from "../domain/ports/IdGenerator.js";
import type { RoomLock } from "../domain/ports/RoomLock.js";
import type { RoomStateStore } from "../domain/ports/RoomStateStore.js";
import { AppError } from "./errors.js";

export interface JoinOutcome {
  room: Room;
  player: Player;
  // true if the token identified a player already in a room
  resumed: boolean;
}

interface PlayerServiceDeps {
  rooms: RoomStateStore;
  lock: RoomLock;
  clock: Clock;
  ids: IdGenerator;
  notifier: GameNotifier;
}

export class PlayerService {
  constructor(private readonly deps: PlayerServiceDeps) {}

  async join(input: { pin: string; nickname: string; token?: string }): Promise<JoinOutcome> {
    if (!isPinFormat(input.pin)) throw new AppError("PIN_INVALID");

    const resumed = input.token ? await this.resumeWithToken(input.token, input.pin) : null;
    if (resumed) return resumed;
    return this.joinNewPlayer(input.pin, input.nickname, input.token);
  }

  async resume(token: string): Promise<JoinOutcome> {
    const lookup = await this.deps.rooms.lookupToken(token);
    if (!lookup) throw new AppError("TOKEN_INVALID");
    if (lookup.status === "kicked") throw new AppError("PLAYER_KICKED");
    if (lookup.status === "roomClosed") {
      throw new AppError("ROOM_CLOSED", undefined, { reason: lookup.reason });
    }

    const room = await this.deps.rooms.get(lookup.pin);
    if (!room || room.createdAt !== lookup.roomCreatedAt || room.phase === "closed") {
      throw new AppError("TOKEN_INVALID");
    }
    const player = room.players.find((candidate) => candidate.id === lookup.playerId);
    if (!player) throw new AppError("TOKEN_INVALID");

    return { room, player, resumed: true };
  }

  kickPlayer(hostId: string, pin: string, playerId: string): Promise<Room> {
    return this.deps.lock.run(`pin:${pin}`, async () => {
      const room = await this.deps.rooms.get(pin);
      if (!room || room.phase === "closed") throw new AppError("PIN_NOT_FOUND");
      if (room.hostId !== hostId) throw new AppError("NOT_ROOM_HOST");

      const result = lobby.kickPlayer(room, playerId);
      if (!result.ok) throw new AppError(result.code);
      if (!result.kicked) return room;

      // Save room and token revocation atomically before notifying (HU-4.5 FA5)
      await this.deps.rooms.save(result.room, { kind: "kick", token: result.kicked.token });
      this.deps.notifier.playerKicked(pin, result.kicked.id);
      this.deps.notifier.lobbyChanged(result.room);
      return result.room;
    });
  }

  leaveRoom(pin: string, playerId: string): Promise<void> {
    return this.deps.lock.run(`pin:${pin}`, async () => {
      const room = await this.deps.rooms.get(pin);
      if (!room) return;

      const result = lobby.leaveRoom(room, playerId);
      if (!result.ok) throw new AppError(result.code);
      if (!result.left) return;

      // Save room and token removal atomically before notifying (HU-5.3 FA3)
      await this.deps.rooms.save(result.room, { kind: "remove", token: result.left.token });
      this.deps.notifier.lobbyChanged(result.room);
    });
  }

  // A token that does not lead to a live membership is expired: the caller joins as new
  private async resumeWithToken(token: string, pin: string): Promise<JoinOutcome | null> {
    const lookup = await this.deps.rooms.lookupToken(token);
    if (!lookup) return null;
    if (lookup.status === "kicked") {
      // HU-5.4 step 5: being kicked does not prevent a fresh join while the lobby is still open
      return null;
    }
    if (lookup.status === "roomClosed") {
      if (lookup.pin !== pin) return null;
      const current = await this.deps.rooms.get(pin);
      if (current && current.createdAt !== lookup.roomCreatedAt) return null;
      throw new AppError("PIN_NOT_FOUND");
    }

    const previous = await this.deps.rooms.get(lookup.pin);
    if (!previous || previous.createdAt !== lookup.roomCreatedAt || previous.phase === "closed") {
      return null;
    }
    const player = previous.players.find((candidate) => candidate.id === lookup.playerId);
    if (!player) return null;

    const outcome: JoinOutcome = { room: previous, player, resumed: true };
    if (lookup.pin === pin) return outcome;
    if (previous.phase === "final") return null;
    if (previous.phase === "lobby") {
      throw new AppError("ALREADY_IN_OTHER_ROOM", undefined, { pin: lookup.pin });
    }
    // The game of the other room is running: the caller returns to it
    return outcome;
  }

  private joinNewPlayer(pin: string, nickname: string, previousToken?: string): Promise<JoinOutcome> {
    return this.deps.lock.run(`pin:${pin}`, async () => {
      const room = await this.deps.rooms.get(pin);
      if (!room || room.phase === "final" || room.phase === "closed") {
        throw new AppError("PIN_NOT_FOUND");
      }
      const result = lobby.joinRoom(room, {
        playerId: this.deps.ids.playerId(),
        token: this.deps.ids.playerToken(),
        nickname,
        now: this.deps.clock.now(),
      });
      if (!result.ok) throw new AppError(result.code);

      // Save first, notify after: a rejected or failed join never reaches the host.
      // If the caller sent a stale/kicked token, remove it atomically when saving the new player.
      const tokenChange = previousToken ? { kind: "remove" as const, token: previousToken } : undefined;
      await this.deps.rooms.save(result.room, tokenChange);
      this.deps.notifier.lobbyChanged(result.room);
      return { room: result.room, player: result.player, resumed: false };
    });
  }
}
