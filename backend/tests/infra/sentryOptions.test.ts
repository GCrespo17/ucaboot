import { describe, expect, it } from "vitest";
import { buildSentryInitOptions, sampleTrace, scrubSentryEvent } from "../../src/infra/observability/sentryOptions.js";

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
    expect(sampleTrace(0, { name: "GET /api/quizzes", parentSampled: true })).toBe(0);
  });

  it("debe respetar parentSampled para mantener distributed tracing", () => {
    expect(sampleTrace(0.1, { name: "GET /api/quizzes", parentSampled: true })).toBe(1);
    expect(sampleTrace(0.5, { name: "GET /api/quizzes", parentSampled: false })).toBe(0);
    expect(sampleTrace(0.1, { name: "GET /api/health", parentSampled: true })).toBe(0);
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

  it("debe redactar recursivamente objetos anidados y arreglos en extra sin mutar el original", () => {
    const event = {
      extra: {
        payload: {
          token: "secret",
          items: [{ playerToken: "abc", ok: true }],
        },
      },
    };

    const scrubbed = scrubSentryEvent(event);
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

    const scrubbed = scrubSentryEvent({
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

describe("buildSentryInitOptions", () => {
  it("debe permitir inicializar solo con spotlight cuando dsn está vacío", () => {
    const options = buildSentryInitOptions({
      dsn: "",
      spotlight: "http://spotlight:8969/stream",
      environment: "development",
      tracesSampleRate: 1,
    });

    expect(options.dsn).toBeUndefined();
    expect(options.spotlight).toBe("http://spotlight:8969/stream");
  });

  it("debe preservar dsn y omitir spotlight cuando spotlight está vacío", () => {
    const options = buildSentryInitOptions({
      dsn: "https://key@o1.ingest.sentry.io/1",
      spotlight: "",
      environment: "production",
      tracesSampleRate: 0.1,
    });

    expect(options.dsn).toBe("https://key@o1.ingest.sentry.io/1");
    expect("spotlight" in options).toBe(false);
  });
});
