import { describe, expect, it } from "vitest";
import { sampleTrace, scrubSentryEvent } from "../../src/infra/observability/sentryOptions.js";

describe("sampleTrace", () => {
  it("debe retornar 0 para transacciones de /api/health", () => {
    expect(sampleTrace(0.5, { name: "GET /api/health" })).toBe(0);
    expect(sampleTrace(0.5, { name: "GET", attributes: { "url.path": "/api/health" } })).toBe(0);
    expect(sampleTrace(0.5, { name: "GET", attributes: { "http.route": "/api/health" } })).toBe(0);
  });

  it("debe retornar el rate configurado para rutas normales", () => {
    expect(sampleTrace(0.1, { name: "GET /api/quizzes" })).toBe(0.1);
  });

  it("debe retornar 0 cuando tracesSampleRate es 0", () => {
    expect(sampleTrace(0, { name: "GET /api/quizzes" })).toBe(0);
  });
});

describe("scrubSentryEvent", () => {
  it("debe redactar credenciales y tokens en headers y extra sin alterar otros campos", () => {
    const event = {
      request: {
        headers: {
          Authorization: "Bearer secret-jwt",
          cookie: "session=abc",
          "user-agent": "vitest",
        },
      },
      extra: {
        playerToken: "tok-123",
        token: "tok-456",
        password: "my-password",
        pin: "123456",
      },
    };

    const scrubbed = scrubSentryEvent(event);

    expect(scrubbed.request.headers).toEqual({
      Authorization: "[Filtered]",
      cookie: "[Filtered]",
      "user-agent": "vitest",
    });
    expect(scrubbed.extra).toEqual({
      playerToken: "[Filtered]",
      token: "[Filtered]",
      password: "[Filtered]",
      pin: "123456",
    });
    // Ensures original object is not mutated
    expect(event.request.headers.Authorization).toBe("Bearer secret-jwt");
  });
});
