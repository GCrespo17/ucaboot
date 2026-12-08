import type { Room, RoomCloseReason } from "../game/model/room.js";

// Grows with each branch: later steps add the round and results notifications
export interface GameNotifier {
  lobbyChanged(room: Room): void;
  questionOpened(room: Room, now: number): void;
  answerCountChanged(room: Room): void;
  roundClosed(room: Room): void;
  gameFinished(room: Room): void;
  playerKicked(pin: string, playerId: string): void;
  roomClosed(pin: string, reason: RoomCloseReason): void;
}
