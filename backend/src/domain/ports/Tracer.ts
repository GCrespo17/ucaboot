export interface SpanOptions {
  readonly name: string;
  readonly op: string;
  readonly attributes?: Record<string, string | number | boolean>;
  readonly root?: boolean;
}

/**
 * Port for tracing transport or background operations without coupling callers to an observability SDK.
 */
export interface Tracer {
  trace<T>(options: SpanOptions, run: () => Promise<T>): Promise<T>;
}
