import type { Room, RoomCloseReason } from "../../src/domain/game/model/room.js";
import type { EndReason } from "../../src/domain/history/gameRecord.js";
import type { Clock } from "../../src/domain/ports/Clock.js";
import type { ErrorContext, ErrorReporter } from "../../src/domain/ports/ErrorReporter.js";
import type { GameNotifier } from "../../src/domain/ports/GameNotifier.js";
import type { HostPresence } from "../../src/domain/ports/HostPresence.js";
import type { IdGenerator } from "../../src/domain/ports/IdGenerator.js";
import type { Logger } from "../../src/domain/ports/Logger.js";
import type { Scheduler } from "../../src/domain/ports/Scheduler.js";
import type { SpanHandle, SpanOptions, Tracer } from "../../src/domain/ports/Tracer.js";

export class FakeClock implements Clock {
  constructor(private current: number) {}

  now(): number {
    return this.current;
  }

  set(time: number): void {
    this.current = time;
  }

  advance(ms: number): void {
    this.current += ms;
  }
}

interface ScheduledTask {
  at: number;
  task: () => Promise<void>;
}

export class ManualScheduler implements Scheduler {
  private readonly tasks = new Map<string, ScheduledTask>();

  schedule(key: string, at: number, task: () => Promise<void>): void {
    this.tasks.set(key, { at, task });
  }

  cancel(key: string): void {
    this.tasks.delete(key);
  }

  has(key: string): boolean {
    return this.tasks.has(key);
  }

  scheduledAt(key: string): number | undefined {
    return this.tasks.get(key)?.at;
  }

  async runDue(now: number): Promise<void> {
    for (const [key, { at, task }] of [...this.tasks]) {
      if (at > now) continue;
      this.tasks.delete(key);
      await task();
    }
  }
}

export class SequenceIdGenerator implements IdGenerator {
  private playerCount = 0;
  private tokenCount = 0;
  private pinCount = 0;

  constructor(private readonly pins: readonly string[] = ["123456"]) {}

  playerId(): string {
    return `p${++this.playerCount}`;
  }

  playerToken(): string {
    return `t${++this.tokenCount}`;
  }

  pin(): string {
    const pin = this.pins[Math.min(this.pinCount, this.pins.length - 1)] ?? "000000";
    this.pinCount++;
    return pin;
  }
}

export interface Notification {
  method: keyof GameNotifier;
  pin: string;
  phase?: Room["phase"];
  now?: number;
  playerId?: string;
  reason?: RoomCloseReason;
}

export class RecordingNotifier implements GameNotifier {
  readonly notifications: Notification[] = [];

  lobbyChanged(room: Room): void {
    this.notifications.push({ method: "lobbyChanged", pin: room.pin, phase: room.phase });
  }

  questionOpened(room: Room, now: number): void {
    this.notifications.push({ method: "questionOpened", pin: room.pin, phase: room.phase, now });
  }

  answerCountChanged(room: Room): void {
    this.notifications.push({ method: "answerCountChanged", pin: room.pin, phase: room.phase });
  }

  roundClosed(room: Room): void {
    this.notifications.push({ method: "roundClosed", pin: room.pin, phase: room.phase });
  }

  gameFinished(room: Room): void {
    this.notifications.push({ method: "gameFinished", pin: room.pin, phase: room.phase });
  }

  playerKicked(pin: string, playerId: string): void {
    this.notifications.push({ method: "playerKicked", pin, playerId });
  }

  roomClosed(pin: string, reason: RoomCloseReason): void {
    this.notifications.push({ method: "roomClosed", pin, reason });
  }
}

// HU-8.4: registra qué partidas se guardaron y permite forzar fallos del almacenamiento
export class RecordingHistory {
  readonly recorded: { pin: string; endReason: EndReason }[] = [];
  failuresLeft = 0;

  async recordFinishedGame(room: Room, endReason: EndReason): Promise<void> {
    if (this.failuresLeft > 0) {
      this.failuresLeft--;
      throw new Error("history unavailable");
    }
    this.recorded.push({ pin: room.pin, endReason });
  }
}

export class FakeHostPresence implements HostPresence {
  private readonly connected = new Map<string, boolean>();

  constructor(private readonly defaultConnected = true) {}

  setConnected(pin: string, isConnected: boolean): void {
    this.connected.set(pin, isConnected);
  }

  async hasConnectedHost(pin: string): Promise<boolean> {
    return this.connected.get(pin) ?? this.defaultConnected;
  }
}

export class SilentLogger implements Logger {
  readonly infos: string[] = [];
  readonly errors: string[] = [];

  info(message: string): void {
    this.infos.push(message);
  }

  error(message: string): void {
    this.errors.push(message);
  }
}

export class RecordingErrorReporter implements ErrorReporter {
  readonly captured: { error: unknown; context?: ErrorContext }[] = [];
  closed = false;

  captureException(error: unknown, context?: ErrorContext): void {
    this.captured.push({ error, context });
  }

  async close(): Promise<void> {
    this.closed = true;
  }
}

export class RecordingTracer implements Tracer {
  readonly spans: (SpanOptions & { errorMessage?: string })[] = [];

  trace<T>(options: SpanOptions, run: (span: SpanHandle) => Promise<T>): Promise<T> {
    const entry: SpanOptions & { errorMessage?: string } = { ...options };
    this.spans.push(entry);
    return run({
      setError(message?: string) {
        entry.errorMessage = message ?? "internal_error";
      },
    });
  }
}
