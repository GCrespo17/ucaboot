import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiErrorMessage, isApiError } from "../../model/api/http";
import { downloadCsv } from "../../model/history/exportCsv";
import { useExportGame, useGame } from "../../model/history/gameQueries";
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
} from "../../model/history/gamePresentation";
import { historyPath, type HistoryNotice } from "./useHistoryViewModel";

const NOT_AVAILABLE: HistoryNotice = { notice: "Esa partida no está disponible." };

// HU-9.2 detalle persistido y HU-9.3 descarga del CSV.
export function useGameDetailViewModel(gameId: string) {
  const navigate = useNavigate();
  const game = useGame(gameId);
  const exportGame = useExportGame();
  const [exportError, setExportError] = useState<string | null>(null);

  const notFound = isApiError(game.error, "GAME_NOT_FOUND");
  const data = game.data;

  const detail = data && {
    title: data.quizTitle,
    finishedAt: data.finishedAt,
    finished: formatFinishedAt(data.finishedAt),
    playersLabel: playersLabel(data.playerCount),
    questionsLabel: questionsLabel(data.presentedQuestions, data.totalQuestions),
    reason: endReasonLabel(data.endReason),
    accuracy: accuracyLabel(data.accuracyPercent),

    players: data.players.map((player) => ({
      nickname: player.nickname,
      rank: player.rank,
      score: scoreLabel(player.totalScore),
      correct: scoreLabel(player.correctCount),
      avgTime: averageTimeLabel(player.avgResponseSeconds),
    })),

    questions: data.questions.map((question) =>
      question.presented
        ? {
            number: question.position + 1,
            text: question.text,
            presented: true as const,
            bars: questionBars(question) ?? [],
            noAnswer: noAnswerLabel(question.noAnswerCount ?? 0),
            options: questionOptions(question).map((option) => ({
              ...option,
              countLabel: answerCountLabel(option.count ?? 0),
            })),
          }
        : {
            number: question.position + 1,
            text: question.text,
            presented: false as const,
          },
    ),
  };

  function download() {
    if (!data || exportGame.isPending) return;
    setExportError(null);
    exportGame.mutate(data.id, {
      onSuccess: (file) => downloadCsv(file, data.finishedAt),
      onError: (error) => {
        if (isApiError(error, "GAME_NOT_FOUND")) {
          navigate(historyPath, { replace: true, state: NOT_AVAILABLE });
          return;
        }
        setExportError(apiErrorMessage(error)); // FA de red o servidor: el detalle sigue visible
      },
    });
  }

  return {
    status: game.isPending ? "cargando" : notFound ? "noDisponible" : game.isError ? "error" : "listo",
    detail,
    notAvailableState: NOT_AVAILABLE,
    loadError: game.isError && !notFound ? apiErrorMessage(game.error) : null,
    retry: () => void game.refetch(),
    exportCsv: download,
    exporting: exportGame.isPending,
    exportLabel: exportGame.isPending ? "Exportando…" : "Exportar CSV",
    exportError,
  };
}
