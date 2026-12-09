import type { SpanOptions, Tracer } from "../../domain/ports/Tracer.js";

/**
 * No-op Tracer used when observability is disabled (local dev without Spotlight/DSN and tests).
 */
export class NoopTracer implements Tracer {
  trace<T>(_options: SpanOptions, run: () => Promise<T>): Promise<T> {
    return run();
  }
}
