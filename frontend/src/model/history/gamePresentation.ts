import { barHeights } from "../rooms/game";
import type { EndReason, GameQuestion } from "../types/history";

// Textos y formas de presentación del historial. No recalcula los datos persistidos.

const dateTime = new Intl.DateTimeFormat("es", { dateStyle: "medium", timeStyle: "short" });
const decimal = new Intl.NumberFormat("es", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat("es");

export type GameQuestionBar = {
  answer: number; // 0..3: color y forma, igual que en la partida
  count: number;
  height: number;
  isCorrect: boolean;
};

export type GameQuestionOption = {
  answer: number;
  text: string;
  isCorrect: boolean;
  count: number | null; // null solo si la pregunta no se presentó
};

export function formatFinishedAt(iso: string): string {
  return dateTime.format(new Date(iso));
}

export function endReasonLabel(reason: EndReason): string {
  return reason === "completed" ? "Partida completada" : "Terminada por ausencia del anfitrión";
}

export function playersLabel(count: number): string {
  return count === 1 ? "1 participante" : `${integer.format(count)} participantes`;
}

export function questionsLabel(presented: number, total: number): string {
  const noun = total === 1 ? "pregunta" : "preguntas";
  const adjective = total === 1 ? "proyectada" : "proyectadas";
  return `${integer.format(presented)} de ${integer.format(total)} ${noun} ${adjective}`;
}

export function accuracyLabel(percent: number): string {
  return `${decimal.format(percent)} %`;
}

export function scoreLabel(score: number): string {
  return integer.format(score);
}

export function averageTimeLabel(seconds: number | null): string {
  return seconds === null ? "—" : `${decimal.format(seconds)} s`;
}

export function answerCountLabel(count: number): string {
  return count === 1 ? "1 respuesta" : `${integer.format(count)} respuestas`;
}

export function noAnswerLabel(count: number): string {
  if (count === 0) return "Nadie quedó sin responder";
  if (count === 1) return "1 no respondió";
  return `${integer.format(count)} no respondieron`;
}

// La posición dentro del array fija color y forma. Una pregunta no presentada no tiene barras.
export function questionBars(question: GameQuestion): GameQuestionBar[] | null {
  if (!question.presented) return null;

  const counts = question.options.map((option) => option.count ?? 0);
  const heights = barHeights(counts);
  return question.options.map((option, answer) => ({
    answer,
    count: counts[answer],
    height: heights[answer],
    isCorrect: option.isCorrect,
  }));
}

export function questionOptions(question: GameQuestion): GameQuestionOption[] {
  return question.options.map((option, answer) => ({
    answer,
    text: option.text,
    isCorrect: option.isCorrect,
    count: question.presented ? (option.count ?? 0) : null,
  }));
}
