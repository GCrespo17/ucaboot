import { getAccessToken } from "../auth/supabase";
import { API_URL } from "./config";

// Error del API con el código del contrato (QUIZ_NOT_FOUND, VALIDATION_ERROR…).
// status 0 significa que no hubo respuesta: red caída o servidor inalcanzable.
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string>;
  readonly retryAfterSeconds?: number;
  // Datos extra del cuerpo de error, por ejemplo { pin, quizId, phase } en HOST_HAS_OPEN_ROOM
  readonly details: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    fields: Record<string, string> = {},
    retryAfterSeconds?: number,
    details: Record<string, unknown> = {},
  ) {
    super(code);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.retryAfterSeconds = retryAfterSeconds;
    this.details = details;
  }
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

type RequestOptions = { method?: Method; body?: unknown; signal?: AbortSignal };

// Llama al backend con el token del anfitrión. Devuelve el JSON, o undefined en un 204.
export async function apiFetch<T>(path: string, { method = "GET", body, signal }: RequestOptions = {}): Promise<T> {
  return requestJson<T>(path, {
    method,
    signal,
    headers: body !== undefined ? { "Content-Type": "application/json" } : {},
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

// Body binario (portada e imagen de pregunta): no usa FormData ni JSON.
export async function apiUpload<T>(
  path: string,
  body: Blob,
  contentType: string,
  signal?: AbortSignal,
): Promise<T> {
  return requestJson<T>(path, {
    method: "PUT",
    signal,
    headers: { "Content-Type": contentType },
    body,
  });
}

export type DownloadedFile = { blob: Blob; filename: string | null };

// Descarga binaria autenticada (CSV del historial): mismo token y errores que el JSON.
export async function apiDownload(path: string, signal?: AbortSignal): Promise<DownloadedFile> {
  const response = await send(path, { method: "GET", headers: {}, signal });
  return {
    blob: await response.blob(),
    filename: filenameFromContentDisposition(response.headers.get("Content-Disposition")),
  };
}

// El backend manda filename="ucaboot-AAAA-MM-DD.csv". Se acepta también filename*=UTF-8''…
export function filenameFromContentDisposition(header: string | null): string | null {
  if (!header) return null;

  const encoded = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header);
  if (encoded?.[1]) {
    try {
      return decodeURIComponent(encoded[1].trim().replace(/^"|"$/g, ""));
    } catch {
      // Si el nombre codificado es inválido, se intenta con filename normal
    }
  }

  const quoted = /filename\s*=\s*"([^"]+)"/i.exec(header);
  if (quoted?.[1]) return quoted[1].trim();
  const plain = /filename\s*=\s*([^;]+)/i.exec(header);
  return plain?.[1]?.trim() ?? null;
}

async function requestJson<T>(
  path: string,
  init: { method: Method; headers: Record<string, string>; body?: BodyInit; signal?: AbortSignal },
): Promise<T> {
  const response = await send(path, init);
  return (response.status === 204 ? undefined : await response.json()) as T;
}

async function send(
  path: string,
  init: { method: Method; headers: Record<string, string>; body?: BodyInit; signal?: AbortSignal },
): Promise<Response> {
  const headers: Record<string, string> = { ...init.headers };
  const token = await getAccessToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: init.method,
      headers,
      body: init.body,
      signal: init.signal,
    });
  } catch (error) {
    // Una consulta cancelada por TanStack Query no es un fallo de red
    if (init.signal?.aborted) throw error;
    throw new ApiError(0, "NETWORK");
  }

  if (!response.ok) throw await toApiError(response);
  return response;
}

const BASE_ERROR_KEYS = new Set(["error", "message", "fields", "retryAfterSeconds"]);

async function toApiError(response: Response): Promise<ApiError> {
  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  const code = typeof data?.error === "string" ? data.error : "INTERNAL";
  const fields = isStringRecord(data?.fields) ? data.fields : {};
  const retryAfter = typeof data?.retryAfterSeconds === "number" ? data.retryAfterSeconds : undefined;
  // El resto del cuerpo, sin las claves que ya tienen su propio campo
  const details = Object.fromEntries(
    Object.entries(data ?? {}).filter(([key]) => !BASE_ERROR_KEYS.has(key)),
  );
  return new ApiError(response.status, code, fields, retryAfter, details);
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return typeof value === "object" && value !== null && Object.values(value).every((v) => typeof v === "string");
}

export function isApiError(error: unknown, code?: string): error is ApiError {
  return error instanceof ApiError && (code === undefined || error.code === code);
}

// Mensaje general para la pantalla. Los errores de campo se muestran aparte (apiFieldErrors).
export function apiErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return "Algo salió mal. Vuelve a intentar.";
  if (error.status === 0) return "No se pudo conectar con el servidor. Revisa tu conexión y vuelve a intentar.";
  if (error.status === 429) {
    const wait = error.retryAfterSeconds ? ` Espera ${error.retryAfterSeconds} s` : " Espera un momento";
    return `Demasiadas peticiones.${wait} y vuelve a intentar.`;
  }
  if (error.status === 401) return "Tu sesión venció. Inicia sesión de nuevo.";
  // HU-2.9: vale para editar, borrar, reordenar y cambiar imágenes de un cuestionario en juego
  if (error.code === "QUIZ_IN_GAME") {
    return "Este cuestionario está en una partida abierta. Podrás editarlo cuando la partida termine.";
  }
  if (error.code === "UNSUPPORTED_MEDIA_TYPE") {
    return "Solo se admiten imágenes JPEG, PNG o WebP.";
  }
  if (error.code === "PAYLOAD_TOO_LARGE") {
    return "La imagen no puede superar los 2 MB.";
  }
  return "El servidor no pudo completar la operación. Vuelve a intentar.";
}

const FIELD_MESSAGES: Record<string, string> = {
  REQUIRED: "Este campo es obligatorio.",
  TOO_LONG: "Es demasiado largo.",
  TOO_FEW: "Faltan elementos.",
  TOO_MANY: "Sobran elementos.",
  NONE_CORRECT: "Marca al menos una opción como correcta.",
  INVALID: "El valor no es válido.",
};

// fields del API ({ title: "TOO_LONG" }) → mensajes para mostrar debajo de cada campo
export function apiFieldErrors(error: ApiError): Record<string, string> {
  return Object.fromEntries(
    Object.entries(error.fields).map(([field, code]) => [field, FIELD_MESSAGES[code] ?? FIELD_MESSAGES.INVALID]),
  );
}
