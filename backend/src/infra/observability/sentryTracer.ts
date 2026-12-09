import * as Sentry from "@sentry/node";
import type { SpanHandle, SpanOptions, Tracer } from "../../domain/ports/Tracer.js";

/**
 * Sentry-backed Tracer adapter creating spans (and optional root traces) around transport handlers.
 */
export class SentryTracer implements Tracer {
  trace<T>(options: SpanOptions, run: (span: SpanHandle) => Promise<T>): Promise<T> {
    const start = () =>
      Sentry.startSpan(
        {
          name: options.name,
          op: options.op,
          attributes: options.attributes,
        },
        (span) =>
          run({
            setError(message?: string) {
              span.setStatus({ code: 2, message: message ?? "internal_error" });
            },
          }),
      );
    return options.root ? Sentry.startNewTrace(start) : start();
  }
}
