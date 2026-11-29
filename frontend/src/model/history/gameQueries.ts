import { useMutation, useQuery } from "@tanstack/react-query";
import { exportGameCsv, getGame, listGames } from "../api/history";

// HU-9.1 lista y HU-9.2 detalle. Cada partida guardada se cachea por su id.
export const gameKeys = {
  list: ["games", "list"] as const,
  detail: (gameId: string) => ["games", "detail", gameId] as const,
};

export function useGames() {
  return useQuery({ queryKey: gameKeys.list, queryFn: ({ signal }) => listGames(signal) });
}

export function useGame(gameId: string) {
  return useQuery({ queryKey: gameKeys.detail(gameId), queryFn: ({ signal }) => getGame(gameId, signal) });
}

// HU-9.3: descarga del CSV sin modificar la partida ni la caché
export function useExportGame() {
  return useMutation({ mutationFn: (gameId: string) => exportGameCsv(gameId) });
}
