import * as Sentry from "@sentry/node";
import type { SpanOptions, Tracer } from "../../domain/ports/Tracer.js";

/**
 * Sentry-backed Tracer adapter creating spans (and optional root traces) around transport handlers.
 */
export class SentryTracer implements Tracer {
  trace<T>(options: SpanOptions, run: () => Promise<T>): Promise<T> {
    const start = () =>
      Sentry.startSpan(
        {
          name: options.name,
          op: options.op,
          attributes: options.attributes,
        },
        () => run(),
      );
    return options.root ? Sentry.withActiveSpan(null, start) : start();
  }
}
