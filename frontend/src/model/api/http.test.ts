import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Las pruebas corren en Node: se reemplazan la URL del backend y el token de Supabase
vi.mock("./config", () => ({ API_URL: "http://api.test" }));
vi.mock("../auth/supabase", () => ({ getAccessToken: vi.fn(async () => "token-de-prueba") }));

const {
  ApiError,
  apiDownload,
  apiErrorMessage,
  apiFetch,
  apiFieldErrors,
  apiUpload,
  filenameFromContentDisposition,
} = await import("./http");
const { getAccessToken } = await import("../auth/supabase");

const fetchMock = vi.fn<typeof fetch>();

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiFetch", () => {
  it("envía el token y el cuerpo JSON a la URL del backend", async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, { id: "q1" }));

    const result = await apiFetch("/api/quizzes", { method: "POST", body: { title: "Capitales" } });

    expect(result).toEqual({ id: "q1" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api.test/api/quizzes");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toEqual({ Authorization: "Bearer token-de-prueba", "Content-Type": "application/json" });
    expect(init?.body).toBe('{"title":"Capitales"}');
  });

  it("no manda Authorization sin sesión ni Content-Type sin cuerpo", async () => {
    vi.mocked(getAccessToken).mockResolvedValueOnce(null);
    fetchMock.mockResolvedValue(jsonResponse(200, { quizzes: [] }));

    await apiFetch("/api/quizzes");

    expect(fetchMock.mock.calls[0][1]?.headers).toEqual({});
  });

  it("devuelve undefined en un 204", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(apiFetch("/api/quizzes/q1", { method: "DELETE" })).resolves.toBeUndefined();
  });

  it("convierte el cuerpo de error del contrato en ApiError", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(400, { error: "VALIDATION_ERROR", message: "Invalid request", fields: { title: "TOO_LONG" } }),
    );

    const error = await apiFetch("/api/quizzes").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, code: "VALIDATION_ERROR", fields: { title: "TOO_LONG" }, details: {} });
  });

  it("guarda los datos extra del cuerpo de error en details", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(409, { error: "HOST_HAS_OPEN_ROOM", message: "x", pin: "042137", quizId: "q2", phase: "lobby" }),
    );

    await expect(apiFetch("/api/rooms", { method: "POST", body: { quizId: "q1" } })).rejects.toMatchObject({
      code: "HOST_HAS_OPEN_ROOM",
      details: { pin: "042137", quizId: "q2", phase: "lobby" },
    });
  });

  it("usa INTERNAL si el error no trae cuerpo JSON", async () => {
    fetchMock.mockResolvedValue(new Response("Bad Gateway", { status: 502 }));
    await expect(apiFetch("/api/quizzes")).rejects.toMatchObject({ status: 502, code: "INTERNAL" });
  });

  it("marca un fallo de red con status 0", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(apiFetch("/api/quizzes")).rejects.toMatchObject({ status: 0, code: "NETWORK" });
  });

  it("deja pasar la cancelación de una consulta sin convertirla en error de red", async () => {
    const controller = new AbortController();
    controller.abort();
    const abort = new DOMException("Aborted", "AbortError");
    fetchMock.mockRejectedValue(abort);

    await expect(apiFetch("/api/quizzes", { signal: controller.signal })).rejects.toBe(abort);
  });
});

describe("apiUpload", () => {
  it("envía el Blob en crudo con el Content-Type de la imagen", async () => {
    const file = new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" });
    fetchMock.mockResolvedValue(jsonResponse(200, { id: "q1", coverUrl: "/api/files/a.png" }));

    const result = await apiUpload("/api/quizzes/q1/cover", file, "image/png");

    expect(result).toEqual({ id: "q1", coverUrl: "/api/files/a.png" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api.test/api/quizzes/q1/cover");
    expect(init?.method).toBe("PUT");
    expect(init?.headers).toEqual({
      Authorization: "Bearer token-de-prueba",
      "Content-Type": "image/png",
    });
    expect(init?.body).toBe(file);
  });

  it("conserva los códigos de error de la portada", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(415, { error: "UNSUPPORTED_MEDIA_TYPE", message: "x" }));
    await expect(apiUpload("/api/quizzes/q1/cover", new Blob(), "image/gif")).rejects.toMatchObject({
      status: 415,
      code: "UNSUPPORTED_MEDIA_TYPE",
    });

    fetchMock.mockResolvedValueOnce(jsonResponse(413, { error: "PAYLOAD_TOO_LARGE", message: "x" }));
    await expect(apiUpload("/api/quizzes/q1/cover", new Blob(), "image/jpeg")).rejects.toMatchObject({
      status: 413,
      code: "PAYLOAD_TOO_LARGE",
    });

    fetchMock.mockResolvedValueOnce(jsonResponse(409, { error: "QUIZ_IN_GAME", message: "x" }));
    await expect(apiUpload("/api/quizzes/q1/cover", new Blob(), "image/jpeg")).rejects.toMatchObject({
      status: 409,
      code: "QUIZ_IN_GAME",
    });

    fetchMock.mockResolvedValueOnce(jsonResponse(404, { error: "QUIZ_NOT_FOUND", message: "x" }));
    await expect(apiUpload("/api/quizzes/q1/cover", new Blob(), "image/jpeg")).rejects.toMatchObject({
      status: 404,
      code: "QUIZ_NOT_FOUND",
    });
  });
});

describe("apiDownload", () => {
  it("descarga el archivo con el token y lee el nombre del encabezado", async () => {
    const body = new Blob(["puesto,apodo\n1,Ana"], { type: "text/csv" });
    fetchMock.mockResolvedValue(
      new Response(body, {
        status: 200,
        headers: { "Content-Disposition": 'attachment; filename="ucaboot-2026-11-24.csv"' },
      }),
    );

    const result = await apiDownload("/api/games/g1/export.csv");

    expect(await result.blob.text()).toBe("puesto,apodo\n1,Ana");
    expect(result.filename).toBe("ucaboot-2026-11-24.csv");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api.test/api/games/g1/export.csv");
    expect(init?.method).toBe("GET");
    expect(init?.headers).toEqual({ Authorization: "Bearer token-de-prueba" });
  });

  it("traduce un 404 del archivo y un fallo de red", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(404, { error: "GAME_NOT_FOUND", message: "x" }));
    await expect(apiDownload("/api/games/g1/export.csv")).rejects.toMatchObject({
      status: 404,
      code: "GAME_NOT_FOUND",
    });

    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(apiDownload("/api/games/g1/export.csv")).rejects.toMatchObject({ status: 0, code: "NETWORK" });
  });

  it("acepta filename normal o codificado y devuelve null sin encabezado", () => {
    expect(filenameFromContentDisposition('attachment; filename="ucaboot-2026-11-24.csv"')).toBe(
      "ucaboot-2026-11-24.csv",
    );
    expect(filenameFromContentDisposition("attachment; filename=ucaboot-2026-11-24.csv")).toBe(
      "ucaboot-2026-11-24.csv",
    );
    expect(filenameFromContentDisposition("attachment; filename*=UTF-8''ucaboot-2026-11-24.csv")).toBe(
      "ucaboot-2026-11-24.csv",
    );
    expect(filenameFromContentDisposition(null)).toBeNull();
  });
});

describe("mensajes de error", () => {
  it("traduce los códigos de campo del API", () => {
    const error = new ApiError(400, "VALIDATION_ERROR", { title: "REQUIRED", description: "TOO_LONG", x: "RARO" });
    expect(apiFieldErrors(error)).toEqual({
      title: "Este campo es obligatorio.",
      description: "Es demasiado largo.",
      x: "El valor no es válido.",
    });
  });

  it("explica la red caída y el límite de peticiones", () => {
    expect(apiErrorMessage(new ApiError(0, "NETWORK"))).toMatch(/conectar con el servidor/);
    expect(apiErrorMessage(new ApiError(429, "RATE_LIMITED", {}, 42))).toBe(
      "Demasiadas peticiones. Espera 42 s y vuelve a intentar.",
    );
    expect(apiErrorMessage(new Error("otro"))).toBe("Algo salió mal. Vuelve a intentar.");
  });

  it("HU-2.9: explica que el cuestionario está en una partida, no un error genérico", () => {
    expect(apiErrorMessage(new ApiError(409, "QUIZ_IN_GAME"))).toMatch(/está en una partida abierta/);
  });

  it("explica partida activa e imagen inválida o demasiado grande", () => {
    expect(apiErrorMessage(new ApiError(409, "QUIZ_IN_GAME"))).toMatch(/partida abierta/);
    expect(apiErrorMessage(new ApiError(415, "UNSUPPORTED_MEDIA_TYPE"))).toMatch(/JPEG, PNG o WebP/);
    expect(apiErrorMessage(new ApiError(413, "PAYLOAD_TOO_LARGE"))).toMatch(/2 MB/);
  });
});
