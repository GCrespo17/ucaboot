import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Question } from "../types/quiz";

vi.mock("./http", () => ({
  apiFetch: vi.fn(),
  apiUpload: vi.fn(),
}));

const { apiFetch, apiUpload } = await import("./http");
const { deleteQuestionImage, putQuestionImage } = await import("./quizzes");

const question: Question = {
  id: "question-1",
  text: "¿Hay imagen?",
  imageUrl: "/api/files/imagen.png",
  timeLimitSeconds: 20,
  basePoints: 1000,
  position: 0,
  options: [
    { id: "option-1", text: "Sí", isCorrect: true, position: 0 },
    { id: "option-2", text: "No", isCorrect: false, position: 1 },
  ],
};

beforeEach(() => {
  vi.mocked(apiFetch).mockReset();
  vi.mocked(apiUpload).mockReset();
});

describe("imagen de pregunta", () => {
  it("sube el archivo en crudo a la ruta de esa pregunta", async () => {
    vi.mocked(apiUpload).mockResolvedValue(question);
    const file = new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" });

    await expect(putQuestionImage("quiz-1", "question-1", file, "image/png")).resolves.toBe(question);
    expect(apiUpload).toHaveBeenCalledWith(
      "/api/quizzes/quiz-1/questions/question-1/image",
      file,
      "image/png",
    );
  });

  it("quita la imagen con DELETE y devuelve la pregunta actualizada", async () => {
    const cleared = { ...question, imageUrl: null };
    vi.mocked(apiFetch).mockResolvedValue(cleared);

    await expect(deleteQuestionImage("quiz-1", "question-1")).resolves.toBe(cleared);
    expect(apiFetch).toHaveBeenCalledWith("/api/quizzes/quiz-1/questions/question-1/image", {
      method: "DELETE",
    });
  });
});
