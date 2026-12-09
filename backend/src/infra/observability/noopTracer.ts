import type { SpanHandle, SpanOptions, Tracer } from "../../domain/ports/Tracer.js";

const NOOP_SPAN: SpanHandle = {
  setError() {},
};

/**
 * No-op Tracer used when observability is disabled (local dev without Spotlight/DSN and tests).
 */
export class NoopTracer implements Tracer {
  trace<T>(_options: SpanOptions, run: (span: SpanHandle) => Promise<T>): Promise<T> {
    return run(NOOP_SPAN);
  }
}
