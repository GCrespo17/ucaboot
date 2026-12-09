import type { HostRoomSnapshot, LobbyUpdate } from "../types/room";

// lobby:updated trae la lista completa: reemplaza la anterior, no se suma
export function applyLobbyUpdate(room: HostRoomSnapshot, update: LobbyUpdate): HostRoomSnapshot {
  return { ...room, players: update.players, maxPlayers: update.maxPlayers };
}

// Errores de host:watch que significan que esta pantalla ya no puede mostrar la sala.
// El resto (red, límite de peticiones) se reintenta al reconectar.
const LOST_ROOM: Record<string, string> = {
  PIN_NOT_FOUND: "Esa sala ya no está abierta.",
  NOT_ROOM_HOST: "Esa sala es de otra cuenta.",
  UNAUTHORIZED: "Tu sesión venció. Inicia sesión de nuevo.",
};

export function lostRoomMessage(code: string): string | null {
  return LOST_ROOM[code] ?? null;
}

// HU-4.5: un ack atrasado solo se aplica si la expulsión sigue siendo válida en el lobby.
export function kickAckApplies(room: HostRoomSnapshot, playerId: string): boolean {
  return room.phase === "lobby" && room.players.every((player) => player.playerId !== playerId);
}

// HU-4.5 FA3 y FA5: la partida ya comenzó o no se pudo confirmar la expulsión.
export function kickFailureMessage(code: string): string {
  if (code === "GAME_ALREADY_STARTED") return "La partida ya comenzó. No se puede expulsar desde el lobby.";
  if (code === "TIMEOUT") return "No se pudo confirmar la expulsión. Revisa tu conexión y vuelve a intentar.";
  return "No se pudo expulsar al participante. Vuelve a intentar.";
}
