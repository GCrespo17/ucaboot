import { useState } from "react";
import { useLocation } from "react-router-dom";
import { apiErrorMessage } from "../../model/api/http";
import { useGames } from "../../model/history/gameQueries";
import {
  endReasonLabel,
  formatFinishedAt,
  playersLabel,
  questionsLabel,
} from "../../model/history/gamePresentation";

// Aviso que deja el detalle al volver a la lista (partida inexistente o ajena)
export type HistoryNotice = { notice?: string } | null;

export const historyPath = "/anfitrion/historial";
export const gamePath = (gameId: string) => `${historyPath}/${encodeURIComponent(gameId)}`;

// HU-9.1: lista de partidas guardadas, de la más reciente a la más antigua.
export function useHistoryViewModel() {
  const location = useLocation();
  const games = useGames();
  const [notice, setNotice] = useState(() => (location.state as HistoryNotice)?.notice ?? null);

  const status = games.isPending
    ? "cargando"
    : games.isError
      ? "error"
      : games.data.length === 0
        ? "vacia"
        : "lista";

  const items = (games.data ?? []).map((game) => ({
    id: game.id,
    title: game.quizTitle,
    finishedAt: game.finishedAt,
    finished: formatFinishedAt(game.finishedAt),
    players: playersLabel(game.playerCount),
    questions: questionsLabel(game.presentedQuestions, game.totalQuestions),
    reason: endReasonLabel(game.endReason),
    href: gamePath(game.id),
  }));

  return {
    status,
    items,
    loadError: games.isError ? apiErrorMessage(games.error) : null,
    retry: () => void games.refetch(),
    notice,
    dismissNotice: () => setNotice(null),
  };
}
