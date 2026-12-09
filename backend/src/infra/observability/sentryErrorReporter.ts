import * as Sentry from "@sentry/node";
import type { ErrorContext, ErrorReporter } from "../../domain/ports/ErrorReporter.js";
import { scrubRecord } from "./sentryOptions.js";

/**
 * Sentry-backed ErrorReporter adapter.
 */
export class SentryErrorReporter implements ErrorReporter {
  captureException(error: unknown, context?: ErrorContext): void {
    Sentry.withScope((scope) => {
      if (context?.tags) {
        scope.setTags(context.tags);
      }
      if (context?.extra) {
        scope.setExtras(scrubRecord(context.extra));
      }
      Sentry.captureException(error);
    });
  }

  async close(timeoutMs = 2000): Promise<void> {
    await Sentry.close(timeoutMs);
  }
}
