import type { ZodType } from "zod";
import type { ErrorReporter } from "../../domain/ports/ErrorReporter.js";
import type { Logger } from "../../domain/ports/Logger.js";
import type { SpanHandle, Tracer } from "../../domain/ports/Tracer.js";
import { AppError } from "../../services/errors.js";
import type { Ack } from "../../views/events.js";

export interface SocketHandlerDeps {
  readonly logger: Logger;
  readonly errorReporter?: ErrorReporter;
  readonly tracer?: Tracer;
  readonly event?: string;
}

// Wraps an event handler: validates the payload, runs it and always answers with an Ack
export function handle<Payload, Data>(
  deps: SocketHandlerDeps,
  schema: ZodType<Payload>,
  run: (payload: Payload) => Promise<Data>,
) {
  return async (payload: unknown, ack?: (response: Ack<Data>) => void): Promise<void> => {
    const response =
      deps.tracer && deps.event
        ? await deps.tracer.trace(
            {
              name: `socket ${deps.event}`,
              op: "websocket.server",
              attributes: {
                "messaging.system": "socket.io",
                "messaging.destination.name": deps.event,
              },
              root: true,
            },
            (span) => toAck(deps, schema, run, payload, span),
          )
        : await toAck(deps, schema, run, payload);
    if (typeof ack === "function") ack(response);
  };
}

async function toAck<Payload, Data>(
  deps: SocketHandlerDeps,
  schema: ZodType<Payload>,
  run: (payload: Payload) => Promise<Data>,
  payload: unknown,
  span?: SpanHandle,
): Promise<Ack<Data>> {
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid payload" } };
  }
  try {
    return { ok: true, data: await run(parsed.data) };
  } catch (error) {
    if (error instanceof AppError) {
      return { ok: false, error: { code: error.code, message: error.message, details: error.details } };
    }
    deps.logger.error("unhandled socket error", { error: String(error) });
    span?.setError("internal_error");
    deps.errorReporter?.captureException(error, {
      tags: { transport: "socket", ...(deps.event ? { event: deps.event } : {}) },
    });
    return { ok: false, error: { code: "INTERNAL", message: "Unexpected error" } };
  }
}
