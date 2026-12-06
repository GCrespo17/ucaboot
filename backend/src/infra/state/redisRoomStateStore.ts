import type { Room } from "../../domain/game/model/room.js";
import { isOpen } from "../../domain/game/roomSelectors.js";
import type { RoomStateStore, TokenChange, TokenLookup } from "../../domain/ports/RoomStateStore.js";
import type { RedisClient } from "../redis/client.js";
import { DELETE_IF_MATCH_SCRIPT } from "../redis/scripts.js";

export interface RedisRoomStateStoreOptions {
  keyPrefix?: string;
  activeTtlSeconds?: number;
  finishedTtlSeconds?: number;
}

const DEFAULT_KEY_PREFIX = "ucaboot:";
const DEFAULT_ACTIVE_TTL_S = 2 * 60 * 60; // 2 hours
const DEFAULT_FINISHED_TTL_S = 30 * 60; // 30 minutes

export class RedisRoomStateStore implements RoomStateStore {
  private readonly keyPrefix: string;
  private readonly activeTtlSeconds: number;
  private readonly finishedTtlSeconds: number;

  constructor(
    private readonly client: RedisClient,
    options: RedisRoomStateStoreOptions = {},
  ) {
    this.keyPrefix = options.keyPrefix ?? DEFAULT_KEY_PREFIX;
    this.activeTtlSeconds = options.activeTtlSeconds ?? DEFAULT_ACTIVE_TTL_S;
    this.finishedTtlSeconds = options.finishedTtlSeconds ?? DEFAULT_FINISHED_TTL_S;
  }

  async get(pin: string): Promise<Room | null> {
    const raw = await this.client.get(this.roomKey(pin));
    return raw ? (JSON.parse(raw) as Room) : null;
  }

  async insertIfAbsent(room: Room): Promise<boolean> {
    const open = isOpen(room);
    const roomTtl = open ? this.activeTtlSeconds : this.finishedTtlSeconds;
    const inserted = await this.client.set(this.roomKey(room.pin), JSON.stringify(room), {
      NX: true,
      EX: roomTtl,
    });
    if (inserted !== "OK") return false;

    const tx = this.client.multi();
    if (open) {
      tx.set(this.hostKey(room.hostId), room.pin, { EX: this.activeTtlSeconds });
    }
    this.queueActivePlayerTokens(tx, room, roomTtl);
    await tx.exec();
    return true;
  }

  async save(room: Room, tokenChange?: TokenChange): Promise<void> {
    const open = isOpen(room);
    const roomTtl = open ? this.activeTtlSeconds : this.finishedTtlSeconds;
    const tx = this.client.multi();

    tx.set(this.roomKey(room.pin), JSON.stringify(room), { EX: roomTtl });

    if (open) {
      tx.set(this.hostKey(room.hostId), room.pin, { EX: this.activeTtlSeconds });
    } else {
      tx.eval(DELETE_IF_MATCH_SCRIPT, {
        keys: [this.hostKey(room.hostId)],
        arguments: [room.pin],
      });
    }

    this.queueActivePlayerTokens(tx, room, roomTtl);

    if (tokenChange) {
      this.queueTokenChange(tx, room, tokenChange);
    }

    await tx.exec();
  }

  async findOpenByHost(hostId: string): Promise<Room | null> {
    const pin = await this.client.get(this.hostKey(hostId));
    if (!pin) return null;
    const room = await this.get(pin);
    if (room && room.hostId === hostId && isOpen(room)) return room;

    // Clean up stale host pointer if the room expired or is no longer open
    await this.client.eval(DELETE_IF_MATCH_SCRIPT, {
      keys: [this.hostKey(hostId)],
      arguments: [pin],
    });
    return null;
  }

  async lookupToken(token: string): Promise<TokenLookup | null> {
    const raw = await this.client.get(this.tokenKey(token));
    return raw ? (JSON.parse(raw) as TokenLookup) : null;
  }

  private queueActivePlayerTokens(
    tx: ReturnType<RedisClient["multi"]>,
    room: Room,
    ttlSeconds: number,
  ): void {
    if (room.phase === "closed") return;
    for (const player of room.players) {
      const lookup: TokenLookup = {
        status: "active",
        pin: room.pin,
        playerId: player.id,
        roomCreatedAt: room.createdAt,
      };
      tx.set(this.tokenKey(player.token), JSON.stringify(lookup), { EX: ttlSeconds });
    }
  }

  private queueTokenChange(
    tx: ReturnType<RedisClient["multi"]>,
    room: Room,
    tokenChange: TokenChange,
  ): void {
    switch (tokenChange.kind) {
      case "kick": {
        const lookup: TokenLookup = {
          status: "kicked",
          pin: room.pin,
          roomCreatedAt: room.createdAt,
        };
        tx.set(this.tokenKey(tokenChange.token), JSON.stringify(lookup), {
          EX: this.finishedTtlSeconds,
        });
        return;
      }
      case "remove":
        tx.del(this.tokenKey(tokenChange.token));
        return;
      case "closeRoom":
        for (const token of tokenChange.tokens) {
          const lookup: TokenLookup = {
            status: "roomClosed",
            pin: room.pin,
            roomCreatedAt: room.createdAt,
            reason: tokenChange.reason,
          };
          tx.set(this.tokenKey(token), JSON.stringify(lookup), {
            EX: this.finishedTtlSeconds,
          });
        }
        return;
      default: {
        const exhaustive: never = tokenChange;
        return exhaustive;
      }
    }
  }

  private roomKey(pin: string): string {
    return `${this.keyPrefix}room:${pin}`;
  }

  private hostKey(hostId: string): string {
    return `${this.keyPrefix}host:${hostId}:open`;
  }

  private tokenKey(token: string): string {
    return `${this.keyPrefix}token:${token}`;
  }
}
