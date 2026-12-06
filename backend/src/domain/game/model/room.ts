import type { PlayableQuiz } from "../../quiz/playableQuiz.js";
import type { Player } from "./player.js";
import type { Round } from "./round.js";

export type RoomPhase = "lobby" | "question" | "reveal" | "final" | "closed";

export type RoomCloseReason = "hostClosed" | "hostAbsent";

export type EndReason = "completed" | "hostAbsent";

export interface Room {
  pin: string;
  hostId: string;
  quiz: PlayableQuiz;
  maxPlayers: number;
  createdAt: number;
  phase: RoomPhase;
  currentQuestionIndex: number | null;
  // Order of accepted entry
  players: Player[];
  nextJoinOrder: number;
  // Fixed when the game starts
  rosterIds: string[] | null;
  // rounds[i] exists if question i was shown
  rounds: Round[];
  finishedAt: number | null;
  // Present when the game ended due to host absence (or completed)
  endReason?: EndReason;
}
