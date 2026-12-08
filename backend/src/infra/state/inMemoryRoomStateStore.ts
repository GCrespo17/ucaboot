import type { Room } from "../../domain/game/model/room.js";
import { isOpen } from "../../domain/game/roomSelectors.js";
import type { RoomStateStore, TokenChange, TokenLookup } from "../../domain/ports/RoomStateStore.js";

export class InMemoryRoomStateStore implements RoomStateStore {
  private readonly rooms = new Map<string, Room>();
  private readonly tokens = new Map<string, TokenLookup>();

  async get(pin: string): Promise<Room | null> {
    const room = this.rooms.get(pin);
    return room ? structuredClone(room) : null;
  }

  async insertIfAbsent(room: Room): Promise<boolean> {
    if (this.rooms.has(room.pin)) return false;
    this.store(room);
    return true;
  }

  async save(room: Room, tokenChange?: TokenChange): Promise<void> {
    this.store(room);
    if (!tokenChange) return;
    switch (tokenChange.kind) {
      case "kick":
        this.tokens.set(tokenChange.token, {
          status: "kicked",
          pin: room.pin,
          roomCreatedAt: room.createdAt,
        });
        return;
      case "remove":
        this.tokens.delete(tokenChange.token);
        return;
      case "closeRoom":
        for (const token of tokenChange.tokens) {
          this.tokens.set(token, {
            status: "roomClosed",
            pin: room.pin,
            roomCreatedAt: room.createdAt,
            reason: tokenChange.reason,
          });
        }
        return;
      default: {
        const exhaustive: never = tokenChange;
        return exhaustive;
      }
    }
  }

  async findOpenByHost(hostId: string): Promise<Room | null> {
    for (const room of this.rooms.values()) {
      if (room.hostId === hostId && isOpen(room)) return structuredClone(room);
    }
    return null;
  }

  async lookupToken(token: string): Promise<TokenLookup | null> {
    const entry = this.tokens.get(token);
    return entry ? { ...entry } : null;
  }

  // Copies on the way in too, so the caller cannot mutate stored state
  private store(room: Room): void {
    const copy = structuredClone(room);
    this.rooms.set(copy.pin, copy);
    if (copy.phase !== "closed") {
      for (const player of copy.players) {
        this.tokens.set(player.token, {
          status: "active",
          pin: copy.pin,
          playerId: player.id,
          roomCreatedAt: copy.createdAt,
        });
      }
    }
  }
}
