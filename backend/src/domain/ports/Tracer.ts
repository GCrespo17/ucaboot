export interface SpanOptions {
  readonly name: string;
  readonly op: string;
  readonly attributes?: Record<string, string | number | boolean>;
  readonly root?: boolean;
}

export interface SpanHandle {
  setError(message?: string): void;
}

/**
 * Port for tracing transport or background operations without coupling callers to an observability SDK.
 */
export interface Tracer {
  trace<T>(options: SpanOptions, run: (span: SpanHandle) => Promise<T>): Promise<T>;
}
