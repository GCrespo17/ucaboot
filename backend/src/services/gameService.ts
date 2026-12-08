import { submitAnswer } from "../domain/game/answering.js";
import { advance, closeQuestion, startGame } from "../domain/game/gameFlow.js";
import { HOST_ABSENCE_TIMEOUT_MS, handleHostAbsence } from "../domain/game/hostAbsence.js";
import type { EndReason, Room } from "../domain/game/model/room.js";
import { currentRound } from "../domain/game/roomSelectors.js";
import type { Clock } from "../domain/ports/Clock.js";
import type { GameNotifier } from "../domain/ports/GameNotifier.js";
import type { HostPresence } from "../domain/ports/HostPresence.js";
import type { Logger } from "../domain/ports/Logger.js";
import type { RoomLock } from "../domain/ports/RoomLock.js";
import type { RoomStateStore } from "../domain/ports/RoomStateStore.js";
import type { Scheduler } from "../domain/ports/Scheduler.js";
import { AppError } from "./errors.js";

// HU-8.4: lo implementa GameHistoryService. Se declara acá para no acoplar el flujo del juego al historial completo.
export type FinishedGameRecorder = {
  recordFinishedGame(room: Room, endReason: EndReason): Promise<unknown>;
};

interface GameServiceDeps {
  rooms: RoomStateStore;
  lock: RoomLock;
  clock: Clock;
  scheduler: Scheduler;
  notifier: GameNotifier;
  hostPresence: HostPresence;
  history: FinishedGameRecorder;
  logger: Logger;
}

const roundTimerKey = (pin: string) => `round:${pin}`;
const hostAbsenceKey = (pin: string) => `hostAbsence:${pin}`;

export class GameService {
  // Tracks rooms that reached "final" but failed to persist game history (HU-8.4 FA1 / HU-10.2 FA3)
  private readonly pendingHistoryPins = new Set<string>();

  constructor(private readonly deps: GameServiceDeps) {}

  // Shares the pin:<pin> lock with PlayerService.joinNewPlayer so races at start are serialized (HU-4.6 FA2)
  startGame(hostId: string, pin: string): Promise<Room> {
    return this.deps.lock.run(`pin:${pin}`, async () => {
      const room = await this.deps.rooms.get(pin);
      if (!room || room.phase === "closed") throw new AppError("PIN_NOT_FOUND");
      if (room.hostId !== hostId) throw new AppError("NOT_ROOM_HOST");

      const now = this.deps.clock.now();
      const result = startGame(room, now);
      if (!result.ok) {
        // Idempotent: a second start returns the current state without touching the running round (HU-4.6 FA3)
        if (result.code === "GAME_ALREADY_STARTED") return room;
        throw new AppError(result.code);
      }

      // Save first; only schedule and notify once the new state is persisted (HU-4.6 FA5)
      await this.deps.rooms.save(result.room);
      this.deps.scheduler.cancel(hostAbsenceKey(pin));
      this.scheduleQuestionClose(result.room);
      this.deps.notifier.questionOpened(result.room, now);
      return result.room;
    });
  }

  submitAnswer(input: {
    pin: string;
    playerId: string;
    questionIndex: number;
    optionId: string;
  }): Promise<{ questionIndex: number; optionId: string }> {
    return this.deps.lock.run(`pin:${input.pin}`, async () => {
      const room = await this.deps.rooms.get(input.pin);
      if (!room || room.phase === "closed") throw new AppError("PIN_NOT_FOUND");

      const now = this.deps.clock.now();
      const result = submitAnswer(room, {
        playerId: input.playerId,
        questionIndex: input.questionIndex,
        optionId: input.optionId,
        now,
      });
      if (!result.ok) throw new AppError(result.code);

      const roomToSave = result.allAnswered
        ? closeQuestion(result.room, input.questionIndex, now).room
        : result.room;
      await this.deps.rooms.save(roomToSave);
      if (result.allAnswered) this.deps.scheduler.cancel(roundTimerKey(input.pin));
      // Emit with result.room (still in "question" phase) because toAnswerCountUpdate returns null in "reveal"
      this.deps.notifier.answerCountChanged(result.room);
      if (result.allAnswered) {
        this.deps.notifier.roundClosed(roomToSave);
        if (!(await this.deps.hostPresence.hasConnectedHost(input.pin))) {
          this.scheduleHostAbsence(input.pin);
        }
      }
      return { questionIndex: input.questionIndex, optionId: input.optionId };
    });
  }

  nextQuestion(hostId: string, pin: string, fromQuestionIndex: number): Promise<Room> {
    return this.deps.lock.run(`pin:${pin}`, async () => {
      const room = await this.deps.rooms.get(pin);
      if (!room || room.phase === "closed") throw new AppError("PIN_NOT_FOUND");
      if (room.hostId !== hostId) throw new AppError("NOT_ROOM_HOST");

      const now = this.deps.clock.now();
      const result = advance(room, fromQuestionIndex, now);
      if (!result.ok) throw new AppError(result.code);
      // Idempotent: duplicate advance or stale questionIndex leaves the room untouched (HU-7.4 FA2)
      if (!result.advanced) {
        // The final screen was already reached: retry a store attempt that failed earlier (HU-8.4 FA1 y FA2)
        if (room.phase === "final") await this.recordFinished(room);
        return room;
      }

      // Save first so a failure leaves the reveal intact without losing scores (HU-7.4 FA5)
      await this.deps.rooms.save(result.room);
      this.deps.scheduler.cancel(hostAbsenceKey(pin));
      if (result.room.phase === "question") {
        this.scheduleQuestionClose(result.room);
        this.deps.notifier.questionOpened(result.room, now);
      } else if (result.room.phase === "final") {
        this.deps.notifier.gameFinished(result.room);
        // HU-8.4: the finished game is stored once the room reached the final screen
        await this.recordFinished(result.room, "completed");
      }
      return result.room;
    });
  }

  onHostConnected(pin: string): void {
    this.cancelHostAbsence(pin);
  }

  cancelHostAbsence(pin: string): void {
    this.deps.scheduler.cancel(hostAbsenceKey(pin));
  }

  onHostDisconnected(pin: string): Promise<void> {
    return this.deps.lock.run(`pin:${pin}`, async () => {
      if (await this.deps.hostPresence.hasConnectedHost(pin)) return;
      const room = await this.deps.rooms.get(pin);
      if (!room) return;
      if (
        room.phase === "lobby" ||
        room.phase === "reveal" ||
        (room.phase === "final" && this.pendingHistoryPins.has(pin))
      ) {
        this.scheduleHostAbsence(pin);
      }
    });
  }

  // HU-8.4 FA1: a store failure never blocks the final screen; the insert is idempotent, so a retry is safe.
  private async recordFinished(room: Room, endReason: EndReason = "completed"): Promise<void> {
    try {
      await this.deps.history.recordFinishedGame(room, endReason);
      this.pendingHistoryPins.delete(room.pin);
    } catch (error) {
      this.pendingHistoryPins.add(room.pin);
      this.deps.logger.error("finished game was not stored", {
        pin: room.pin,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private scheduleHostAbsence(pin: string): void {
    const dueAt = this.deps.clock.now() + HOST_ABSENCE_TIMEOUT_MS;
    this.deps.scheduler.schedule(hostAbsenceKey(pin), dueAt, () => this.closeForHostAbsence(pin));
  }

  private closeForHostAbsence(pin: string): Promise<void> {
    return this.deps.lock.run(`pin:${pin}`, async () => {
      // If a host socket reconnected before the lock was acquired, abort the absence close (HU-10.2 FA4)
      if (await this.deps.hostPresence.hasConnectedHost(pin)) return;
      const room = await this.deps.rooms.get(pin);
      if (!room) return;

      // HU-10.2 FA3: retry storing a final game whose history write failed before the host left
      if (room.phase === "final" && this.pendingHistoryPins.has(pin)) {
        await this.recordFinished(room, room.endReason ?? "completed");
        return;
      }

      const outcome = handleHostAbsence(room, this.deps.clock.now());
      if (outcome.action === "noop") return;

      if (outcome.action === "closeLobby") {
        await this.deps.rooms.save(outcome.room, {
          kind: "closeRoom",
          tokens: room.players.map((player) => player.token),
          reason: "hostAbsent",
        });
        this.deps.notifier.roomClosed(pin, "hostAbsent");
        return;
      }

      await this.deps.rooms.save(outcome.room);
      this.deps.notifier.gameFinished(outcome.room);
      await this.recordFinished(outcome.room, "hostAbsent");
    });
  }

  private scheduleQuestionClose(room: Room): void {
    const round = currentRound(room);
    if (!round) return;
    const { pin } = room;
    const { questionIndex, closesAt } = round;
    this.deps.scheduler.schedule(roundTimerKey(pin), closesAt, () => this.closeRoundByTimer(pin, questionIndex));
  }

  private closeRoundByTimer(pin: string, questionIndex: number): Promise<void> {
    return this.deps.lock.run(`pin:${pin}`, async () => {
      const room = await this.deps.rooms.get(pin);
      if (!room) return;
      const round = currentRound(room);
      if (room.phase !== "question" || !round || round.questionIndex !== questionIndex) return;

      const now = this.deps.clock.now();
      // Guard against early timer wakeups: reschedule for the remaining time instead of closing early
      if (now < round.closesAt) {
        this.scheduleQuestionClose(room);
        return;
      }

      const { room: closedRoom, closed } = closeQuestion(room, questionIndex, now);
      if (!closed) return;
      await this.deps.rooms.save(closedRoom);
      this.deps.notifier.roundClosed(closedRoom);
      if (!(await this.deps.hostPresence.hasConnectedHost(pin))) {
        this.scheduleHostAbsence(pin);
      }
    });
  }
}
