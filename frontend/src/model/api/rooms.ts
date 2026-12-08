import type { ActiveRoomResponse, CreatedRoom } from "../types/room";
import { apiFetch } from "./http";

// POST /api/rooms de docs/contrato-eventos.md (sección 2)
export function createRoom(quizId: string): Promise<CreatedRoom> {
  return apiFetch<CreatedRoom>("/api/rooms", { method: "POST", body: { quizId } });
}

// GET /api/rooms/active de docs/contrato-eventos.md (sección 2, HU-10.2)
export function getActiveRoom(): Promise<ActiveRoomResponse> {
  return apiFetch<ActiveRoomResponse>("/api/rooms/active");
}
