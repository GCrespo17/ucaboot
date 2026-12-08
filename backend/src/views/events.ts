import type { EndReason, RoomCloseReason } from "../domain/game/model/room.js";
import type { ErrorCode } from "../services/errors.js";

export type { EndReason, ErrorCode, RoomCloseReason };

// Contract types shared with the frontend. Changes must be additive (see AGENTS.md §8).

export type Ack<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ErrorCode; message: string; details?: Record<string, unknown> } };

export type Phase = "lobby" | "question" | "reveal" | "final";
export type AnswerColor = "red" | "blue" | "yellow" | "green";
export type AnswerShape = "triangle" | "diamond" | "circle" | "square";

export interface PlayerSummary {
  playerId: string;
  nickname: string;
}

export interface HostQuestionOption {
  id: string;
  text: string;
  color: AnswerColor;
  shape: AnswerShape;
}

export interface HostQuestionView {
  questionIndex: number;
  totalQuestions: number;
  text: string;
  imageUrl: string | null;
  options: HostQuestionOption[];
  timeLimit: number;
  closesAt: number;
  serverNow: number;
  answeredCount: number;
  rosterSize: number;
}

export interface PlayerQuestionOption {
  id: string;
  color: AnswerColor;
  shape: AnswerShape;
}

export interface PlayerQuestionView {
  questionIndex: number;
  totalQuestions: number;
  options: PlayerQuestionOption[];
  timeLimit: number;
  closesAt: number;
  serverNow: number;
  answered: boolean;
}

export interface RevealOption {
  id: string;
  text: string;
  color: AnswerColor;
  shape: AnswerShape;
  isCorrect: boolean;
  count: number;
}

export interface PartialStanding {
  rank: number;
  playerId: string;
  nickname: string;
  totalScore: number;
}

export interface RevealView {
  questionIndex: number;
  totalQuestions: number;
  text: string;
  imageUrl: string | null;
  options: RevealOption[];
  noAnswerCount: number;
  rosterSize: number;
  isLastQuestion: boolean;
  leaderboard: PartialStanding[];
}

export type RoundOutcome = "correct" | "incorrect" | "noAnswer";

export interface PlayerRoundResult {
  questionIndex: number;
  outcome: RoundOutcome;
  isCorrect: boolean;
  scoreGained: number;
  totalScore: number;
  rank: number;
}

export interface Standing {
  rank: number;
  playerId: string;
  nickname: string;
  totalScore: number;
  correctCount: number;
  avgResponseSeconds: number | null;
}

export interface FinalView {
  standings: Standing[];
  totalPlayers: number;
  endReason?: EndReason;
}

export interface PlayerFinalResult {
  nickname: string;
  totalScore: number;
  finalRank: number;
  totalPlayers: number;
  endReason?: EndReason;
}

export interface HostRoomSnapshot {
  pin: string;
  phase: Phase;
  quiz: { title: string; coverUrl: string | null; totalQuestions: number };
  maxPlayers: number;
  // Order of accepted entry
  players: PlayerSummary[];
  question: HostQuestionView | null;
  reveal: RevealView | null;
  final: FinalView | null;
  serverNow: number;
}

export interface PlayerRoomSnapshot {
  pin: string;
  // The accepted (normalized) nickname, not the one typed
  nickname: string;
  phase: Phase;
  question: PlayerQuestionView | null;
  result: PlayerRoundResult | null;
  final: PlayerFinalResult | null;
  serverNow: number;
}

export interface PlayerJoinResult {
  // Secret: only travels in the ack of the player's own join
  token: string;
  playerId: string;
  nickname: string;
  room: PlayerRoomSnapshot;
}

export interface LobbyUpdate {
  players: PlayerSummary[];
  count: number;
  maxPlayers: number;
}

export interface AnswerCountUpdate {
  questionIndex: number;
  answeredCount: number;
  rosterSize: number;
}

export interface PlayerAnswerAck {
  questionIndex: number;
  optionId: string;
}

export interface RoomClosedPayload {
  reason: RoomCloseReason;
}

export interface HostKickPayload {
  pin: string;
  playerId: string;
}

export interface HostClosePayload {
  pin: string;
}

export interface HostCloseAck {
  closed: true;
}

export interface PlayerLeaveAck {
  left: true;
}

export interface PlayerResumePayload {
  token: string;
}

export interface ClientToServerEvents {
  "host:watch": (payload: unknown, ack: (response: Ack<HostRoomSnapshot>) => void) => void;
  "host:kick": (payload: unknown, ack: (response: Ack<HostRoomSnapshot>) => void) => void;
  "host:close": (payload: unknown, ack: (response: Ack<HostCloseAck>) => void) => void;
  "host:start": (payload: unknown, ack: (response: Ack<HostRoomSnapshot>) => void) => void;
  "host:next": (payload: unknown, ack: (response: Ack<HostRoomSnapshot>) => void) => void;
  "player:join": (payload: unknown, ack: (response: Ack<PlayerJoinResult>) => void) => void;
  "player:resume": (payload: unknown, ack: (response: Ack<PlayerJoinResult>) => void) => void;
  "player:leave": (payload: unknown, ack: (response: Ack<PlayerLeaveAck>) => void) => void;
  "player:answer": (payload: unknown, ack: (response: Ack<PlayerAnswerAck>) => void) => void;
}

export interface ServerToClientEvents {
  "lobby:updated": (update: LobbyUpdate) => void;
  "question:opened": (question: HostQuestionView | PlayerQuestionView) => void;
  "question:answerCount": (update: AnswerCountUpdate) => void;
  "question:revealed": (reveal: RevealView) => void;
  "round:result": (result: PlayerRoundResult) => void;
  "game:finished": (final: FinalView) => void;
  "game:over": (final: PlayerFinalResult) => void;
  "room:closed": (payload: RoomClosedPayload) => void;
  "player:kicked": (payload: Record<string, never>) => void;
}

export interface SocketData {
  // Supabase user id from the handshake; null for participants
  hostId: string | null;
  // Set by a successful player:join
  player: { pin: string; playerId: string } | null;
  // Resolved in the handshake from TRUST_PROXY_HOPS; used for rate limiting
  clientIp: string;
}
