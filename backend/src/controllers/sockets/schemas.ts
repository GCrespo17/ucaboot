import { z } from "zod";

export const hostWatchPayload = z.object({ pin: z.string().min(1).max(20) });

export const hostKickPayload = z.object({
  pin: z.string().min(1).max(20),
  playerId: z.string().min(1).max(100),
});

export const hostClosePayload = z.object({ pin: z.string().min(1).max(20) });

export const hostStartPayload = z.object({ pin: z.string().min(1).max(20) });

export const hostNextPayload = z.object({
  pin: z.string().min(1).max(20),
  questionIndex: z.number().int().min(0),
});

export const playerJoinPayload = z.object({
  // The service checks the format so it can answer PIN_INVALID
  pin: z.string().max(20),
  nickname: z.string().max(100),
  token: z.string().max(200).optional(),
});

export const playerResumePayload = z.object({
  token: z.string().min(1).max(200),
});

export const playerLeavePayload = z.object({}).optional().default({});

export const playerAnswerPayload = z.object({
  questionIndex: z.number().int().min(0),
  optionId: z.string().min(1).max(100),
});
