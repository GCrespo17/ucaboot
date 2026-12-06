import { describe, expect, it } from "vitest";
import { closeQuestion } from "../../src/domain/game/gameFlow.js";
import { HOST_ABSENCE_TIMEOUT_MS, handleHostAbsence } from "../../src/domain/game/hostAbsence.js";
import { T0, makeLobby, makeStartedRoom } from "./fixtures.js";

describe("handleHostAbsence (HU-10.2 FA2/FA3)", () => {
  it("define el timeout de ausencia en 15 minutos", () => {
    expect(HOST_ABSENCE_TIMEOUT_MS).toBe(15 * 60_000);
  });

  it("cierra la sala sin finalizar partida si está en lobby (FA2)", () => {
    const lobby = makeLobby(2);
    const snapshot = structuredClone(lobby);

    const outcome = handleHostAbsence(lobby, T0 + HOST_ABSENCE_TIMEOUT_MS);

    expect(outcome.action).toBe("closeLobby");
    expect(outcome.room.phase).toBe("closed");
    expect(lobby).toEqual(snapshot);
  });

  it("finaliza la partida con endReason hostAbsent si está en reveal (FA3)", () => {
    const revealed = closeQuestion(makeStartedRoom(2), 0, T0 + 10_000).room;
    const snapshot = structuredClone(revealed);

    const outcome = handleHostAbsence(revealed, T0 + 10_000 + HOST_ABSENCE_TIMEOUT_MS);

    expect(outcome.action).toBe("finishGame");
    expect(outcome.room.phase).toBe("final");
    expect(outcome.room.finishedAt).toBe(T0 + 10_000 + HOST_ABSENCE_TIMEOUT_MS);
    expect(outcome.room.endReason).toBe("hostAbsent");
    expect(revealed).toEqual(snapshot);
  });

  it("no hace nada si la pregunta sigue abierta (question), o si ya está en final o closed", () => {
    const question = makeStartedRoom(2);
    expect(handleHostAbsence(question, T0 + 5_000)).toEqual({ action: "noop", room: question });

    const finalRoom = { ...makeLobby(1), phase: "final" as const, finishedAt: T0 };
    expect(handleHostAbsence(finalRoom, T0 + HOST_ABSENCE_TIMEOUT_MS)).toEqual({
      action: "noop",
      room: finalRoom,
    });

    const closed = { ...makeLobby(1), phase: "closed" as const };
    expect(handleHostAbsence(closed, T0 + HOST_ABSENCE_TIMEOUT_MS)).toEqual({
      action: "noop",
      room: closed,
    });
  });
});
