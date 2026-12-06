import type { DownloadedFile } from "../api/http";

// HU-9.3: nombre seguro y descarga del CSV que ya armó el backend.

export function csvFilename(filename: string | null, finishedAt: string): string {
  // Nunca usar rutas del encabezado como destino local
  const fromHeader = filename?.split(/[\\/]/).pop()?.trim();
  if (fromHeader) return fromHeader;

  const day = new Date(finishedAt).toISOString().slice(0, 10);
  return `ucaboot-${day}.csv`;
}

export function downloadCsv(file: DownloadedFile, finishedAt: string): void {
  const url = URL.createObjectURL(file.blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = csvFilename(file.filename, finishedAt);
  anchor.rel = "noopener";
  anchor.style.display = "none";

  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Firefox y Safari pueden no haber empezado a leer el blob al terminar click()
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
