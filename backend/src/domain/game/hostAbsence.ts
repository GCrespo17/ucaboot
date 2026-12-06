import type { Room } from "./model/room.js";

// HU-10.2 FA2 / FA3: 15 minutes without any connected host socket
export const HOST_ABSENCE_TIMEOUT_MS = 15 * 60_000;

export type HostAbsenceOutcome =
  | { action: "closeLobby"; room: Room }
  | { action: "finishGame"; room: Room }
  | { action: "noop"; room: Room };

export function handleHostAbsence(room: Room, now: number): HostAbsenceOutcome {
  if (room.phase === "lobby") {
    return { action: "closeLobby", room: { ...room, phase: "closed" } };
  }
  if (room.phase === "reveal") {
    return {
      action: "finishGame",
      room: { ...room, phase: "final", finishedAt: now, endReason: "hostAbsent" },
    };
  }
  return { action: "noop", room };
}
