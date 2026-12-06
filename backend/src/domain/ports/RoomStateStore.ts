import type { Room, RoomCloseReason } from "../game/model/room.js";

export type TokenLookup =
  | { status: "active"; pin: string; playerId: string; roomCreatedAt: number }
  | { status: "kicked"; pin: string; roomCreatedAt: number }
  | { status: "roomClosed"; pin: string; roomCreatedAt: number; reason: RoomCloseReason };

export type TokenChange =
  | { kind: "kick"; token: string }
  | { kind: "remove"; token: string }
  | { kind: "closeRoom"; tokens: readonly string[]; reason: RoomCloseReason };

export interface RoomStateStore {
  get(pin: string): Promise<Room | null>;
  // false if the PIN already exists
  insertIfAbsent(room: Room): Promise<boolean>;
  // Replaces the whole room and applies any token state change atomically
  save(room: Room, tokenChange?: TokenChange): Promise<void>;
  findOpenByHost(hostId: string): Promise<Room | null>;
  lookupToken(token: string): Promise<TokenLookup | null>;
}
