import type { ErrorReporter } from "../../domain/ports/ErrorReporter.js";

/**
 * No-op ErrorReporter used when SENTRY_DSN is unset (local dev and tests).
 */
export class NoopErrorReporter implements ErrorReporter {
  captureException(): void {}

  async close(): Promise<void> {}
}
