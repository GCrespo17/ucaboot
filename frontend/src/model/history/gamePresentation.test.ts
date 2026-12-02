import { describe, expect, it } from "vitest";
import type { GameQuestion } from "../types/history";
import {
  accuracyLabel,
  answerCountLabel,
  averageTimeLabel,
  endReasonLabel,
  formatFinishedAt,
  noAnswerLabel,
  playersLabel,
  questionBars,
  questionOptions,
  questionsLabel,
  scoreLabel,
} from "./gamePresentation";

function question(overrides: Partial<GameQuestion> = {}): GameQuestion {
  return {
    position: 0,
    text: "Capital de Francia",
    presented: true,
    noAnswerCount: 1,
    options: [
      { text: "París", isCorrect: true, count: 2 },
      { text: "Roma", isCorrect: false, count: 1 },
      { text: "Lyon", isCorrect: false, count: 0 },
    ],
    ...overrides,
  };
}

describe("presentación del historial", () => {
  it("formatea fechas y motivos de cierre", () => {
    expect(formatFinishedAt("2026-11-24T22:15:00.000Z")).toContain("2026");
    expect(endReasonLabel("completed")).toBe("Partida completada");
    expect(endReasonLabel("hostAbsent")).toBe("Terminada por ausencia del anfitrión");
  });

  it("usa singular, plural y los valores persistidos sin recalcularlos", () => {
    expect(playersLabel(0)).toBe("0 participantes");
    expect(playersLabel(1)).toBe("1 participante");
    expect(playersLabel(4)).toBe("4 participantes");
    expect(questionsLabel(1, 1)).toBe("1 de 1 pregunta proyectada");
    expect(questionsLabel(3, 5)).toBe("3 de 5 preguntas proyectadas");
    expect(accuracyLabel(33.3)).toBe("33,3 %");
    expect(scoreLabel(1000)).toBe("1000");
    expect(scoreLabel(12345)).toBe("12.345");
    expect(averageTimeLabel(1.5)).toBe("1,5 s");
    expect(averageTimeLabel(null)).toBe("—");
    expect(answerCountLabel(0)).toBe("0 respuestas");
    expect(answerCountLabel(1)).toBe("1 respuesta");
    expect(noAnswerLabel(0)).toBe("Nadie quedó sin responder");
    expect(noAnswerLabel(1)).toBe("1 no respondió");
    expect(noAnswerLabel(3)).toBe("3 no respondieron");
  });

  it("convierte los conteos en barras relativas y conserva la correcta", () => {
    expect(questionBars(question())).toEqual([
      { answer: 0, count: 2, height: 100, isCorrect: true },
      { answer: 1, count: 1, height: 50, isCorrect: false },
      { answer: 2, count: 0, height: 0, isCorrect: false },
    ]);
  });

  it("deja todas las barras en cero cuando nadie respondió", () => {
    const bars = questionBars(
      question({
        noAnswerCount: 3,
        options: [
          { text: "Sí", isCorrect: true, count: 0 },
          { text: "No", isCorrect: false, count: 0 },
        ],
      }),
    );

    expect(bars?.map((bar) => bar.height)).toEqual([0, 0]);
    expect(noAnswerLabel(3)).toBe("3 no respondieron");
  });

  it("no inventa distribución para una pregunta no presentada", () => {
    const absent = question({
      presented: false,
      noAnswerCount: null,
      options: [
        { text: "Sí", isCorrect: true, count: null },
        { text: "No", isCorrect: false, count: null },
      ],
    });

    expect(questionBars(absent)).toBeNull();
    expect(questionOptions(absent).map((option) => option.count)).toEqual([null, null]);
  });
});
