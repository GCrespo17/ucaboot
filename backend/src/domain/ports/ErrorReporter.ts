export interface ErrorContext {
  readonly tags?: Record<string, string>;
  readonly extra?: Record<string, unknown>;
}

/**
 * Port for reporting unexpected runtime errors to an observability backend.
 */
export interface ErrorReporter {
  captureException(error: unknown, context?: ErrorContext): void;
  close(timeoutMs?: number): Promise<void>;
}
