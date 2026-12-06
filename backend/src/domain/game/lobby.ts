import type { Result } from "./errors.js";
import type { Player } from "./model/player.js";
import type { Room } from "./model/room.js";
import { isValidNickname, nicknameKey, normalizeNickname } from "./nickname.js";

export function joinRoom(
  room: Room,
  input: { playerId: string; token: string; nickname: string; now: number },
): Result<{ room: Room; player: Player }> {
  if (room.phase !== "lobby") return { ok: false, code: "GAME_ALREADY_STARTED" };
  const nickname = normalizeNickname(input.nickname);
  if (!isValidNickname(nickname)) return { ok: false, code: "NICKNAME_INVALID" };
  const key = nicknameKey(nickname);
  if (room.players.some((existing) => existing.nicknameKey === key)) {
    return { ok: false, code: "NICKNAME_TAKEN" };
  }
  if (room.players.length >= room.maxPlayers) return { ok: false, code: "ROOM_FULL" };
  const player: Player = {
    id: input.playerId,
    token: input.token,
    nickname,
    nicknameKey: key,
    joinOrder: room.nextJoinOrder,
    joinedAt: input.now,
  };
  return {
    ok: true,
    room: { ...room, players: [...room.players, player], nextJoinOrder: room.nextJoinOrder + 1 },
    player,
  };
}

function withoutPlayer(room: Room, playerId: string): { room: Room; removed: Player | null } {
  const removed = room.players.find((player) => player.id === playerId) ?? null;
  if (!removed) return { room, removed: null };
  return {
    room: { ...room, players: room.players.filter((player) => player.id !== playerId) },
    removed,
  };
}

export function kickPlayer(
  room: Room,
  playerId: string,
): Result<{ room: Room; kicked: Player | null }> {
  if (room.phase !== "lobby") return { ok: false, code: "GAME_ALREADY_STARTED" };
  const { room: updated, removed } = withoutPlayer(room, playerId);
  return { ok: true, room: updated, kicked: removed };
}

export function leaveRoom(
  room: Room,
  playerId: string,
): Result<{ room: Room; left: Player | null }> {
  if (room.phase === "closed") return { ok: true, room, left: null };
  if (room.phase !== "lobby") return { ok: false, code: "GAME_ALREADY_STARTED" };
  const { room: updated, removed } = withoutPlayer(room, playerId);
  return { ok: true, room: updated, left: removed };
}

export function closeLobby(room: Room): Result<{ room: Room; closedNow: boolean }> {
  if (room.phase === "closed") return { ok: true, room, closedNow: false };
  if (room.phase !== "lobby") return { ok: false, code: "GAME_ALREADY_STARTED" };
  return {
    ok: true,
    room: { ...room, phase: "closed" },
    closedNow: true,
  };
}
