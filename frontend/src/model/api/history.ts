import type { GameDetail, GameSummary } from "../types/history";
import { apiDownload, apiFetch, type DownloadedFile } from "./http";

// Rutas del historial de docs/contrato-api.md (sección 8)
const BASE = "/api/games";

const gamePath = (gameId: string) => `${BASE}/${encodeURIComponent(gameId)}`;

export async function listGames(signal?: AbortSignal): Promise<GameSummary[]> {
  const { games } = await apiFetch<{ games: GameSummary[] }>(BASE, { signal });
  return games;
}

export function getGame(gameId: string, signal?: AbortSignal): Promise<GameDetail> {
  return apiFetch<GameDetail>(gamePath(gameId), { signal });
}

// HU-9.3: el backend arma el CSV; el frontend solo descarga el archivo
export function exportGameCsv(gameId: string): Promise<DownloadedFile> {
  return apiDownload(`${gamePath(gameId)}/export.csv`);
}
