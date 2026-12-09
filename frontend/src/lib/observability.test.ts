import { describe, expect, it, vi } from "vitest";

vi.mock("../model/api/config", () => ({ API_URL: "" }));
vi.mock("../model/auth/supabase", () => ({ getAccessToken: vi.fn(async () => null) }));

const { ApiError } = await import("../model/api/http");
const {
  buildSocketBreadcrumb,
  buildTracePropagationTargets,
  parseSampleRate,
  scrubFrontendEvent,
  shouldReportFrontendError,
} = await import("./observability");

describe("parseSampleRate", () => {
  it("debe usar el fallback para valores ausentes o fuera de rango", () => {
    expect(parseSampleRate(undefined)).toBe(0);
    expect(parseSampleRate("")).toBe(0);
    expect(parseSampleRate("abc")).toBe(0);
    expect(parseSampleRate("-0.5")).toBe(0);
    expect(parseSampleRate("1.5")).toBe(0);
    expect(parseSampleRate("invalid", 0.2)).toBe(0.2);
  });

  it("debe parsear valores válidos entre 0 y 1", () => {
    expect(parseSampleRate("0")).toBe(0);
    expect(parseSampleRate("0.1")).toBe(0.1);
    expect(parseSampleRate("1")).toBe(1);
  });
});

describe("buildTracePropagationTargets", () => {
  it("debe incluir rutas relativas y el origen del API cuando está configurado", () => {
    expect(buildTracePropagationTargets("")).toEqual([/^\//]);
    expect(buildTracePropagationTargets("https://api.render.com/")).toEqual([
      /^\//,
      "https://api.render.com",
    ]);
  });
});

describe("shouldReportFrontendError", () => {
  it("no debe reportar errores de red (status 0) ni errores 4xx", () => {
    expect(shouldReportFrontendError(new ApiError(0, "NETWORK"))).toBe(false);
    expect(shouldReportFrontendError(new ApiError(400, "VALIDATION_ERROR"))).toBe(false);
    expect(shouldReportFrontendError(new ApiError(401, "UNAUTHORIZED"))).toBe(false);
    expect(shouldReportFrontendError(new ApiError(429, "RATE_LIMITED"))).toBe(false);
  });

  it("debe reportar errores 5xx del API y excepciones inesperadas de JS", () => {
    expect(shouldReportFrontendError(new ApiError(500, "INTERNAL"))).toBe(true);
    expect(shouldReportFrontendError(new ApiError(503, "SERVICE_UNAVAILABLE"))).toBe(true);
    expect(shouldReportFrontendError(new Error("boom"))).toBe(true);
  });
});

describe("scrubFrontendEvent", () => {
  it("debe redactar tokens y credenciales sin mutar otros campos", () => {
    const event = {
      request: {
        headers: {
          authorization: "Bearer jwt",
          "content-type": "application/json",
        },
      },
      extra: {
        token: "abc",
        playerToken: "xyz",
        password: "secret",
        source: "react-query",
      },
    };

    const scrubbed = scrubFrontendEvent(event);
    expect(scrubbed.request.headers).toEqual({
      authorization: "[Filtered]",
      "content-type": "application/json",
    });
    expect(scrubbed.extra).toEqual({
      token: "[Filtered]",
      playerToken: "[Filtered]",
      password: "[Filtered]",
      source: "react-query",
    });
  });

  it("debe redactar recursivamente objetos anidados y arreglos sin mutar el original", () => {
    const event = {
      extra: {
        payload: {
          token: "secret",
          items: [{ playerToken: "abc", ok: true }],
        },
      },
    };

    const scrubbed = scrubFrontendEvent(event);
    expect(scrubbed.extra).toEqual({
      payload: {
        token: "[Filtered]",
        items: [{ playerToken: "[Filtered]", ok: true }],
      },
    });
    expect(event.extra.payload.token).toBe("secret");
  });

  it("debe redactar referencias compartidas y cortar ciclos con [Circular]", () => {
    const shared = { token: "secret-shared", ok: true };
    const circular: Record<string, unknown> = { password: "secret-password" };
    circular.self = circular;

    const scrubbed = scrubFrontendEvent({
      extra: {
        first: shared,
        second: shared,
        circular,
      },
    });

    expect(scrubbed.extra).toEqual({
      first: { token: "[Filtered]", ok: true },
      second: { token: "[Filtered]", ok: true },
      circular: { password: "[Filtered]", self: "[Circular]" },
    });
  });
});

describe("buildSocketBreadcrumb", () => {
  it("debe formatear breadcrumbs de eventos entrantes, salientes y de ciclo de vida", () => {
    expect(buildSocketBreadcrumb("out", "player:join")).toEqual({
      category: "websocket",
      level: "info",
      message: "→ player:join",
      data: { direction: "out", event: "player:join" },
    });

    expect(buildSocketBreadcrumb("in", "question:opened")).toEqual({
      category: "websocket",
      level: "info",
      message: "← question:opened",
      data: { direction: "in", event: "question:opened" },
    });

    expect(buildSocketBreadcrumb("lifecycle", "connect")).toEqual({
      category: "websocket",
      level: "info",
      message: "• connect",
      data: { direction: "lifecycle", event: "connect" },
    });

    expect(buildSocketBreadcrumb("lifecycle", "connect_error", { message: "xhr poll error" })).toEqual({
      category: "websocket",
      level: "error",
      message: "• connect_error",
      data: { direction: "lifecycle", event: "connect_error", message: "xhr poll error" },
    });
  });
});
