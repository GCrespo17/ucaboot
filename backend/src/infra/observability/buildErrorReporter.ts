import { env } from "../../config/env.js";
import type { ErrorReporter } from "../../domain/ports/ErrorReporter.js";
import { NoopErrorReporter } from "./noopErrorReporter.js";
import { SentryErrorReporter } from "./sentryErrorReporter.js";

/**
 * Selects the ErrorReporter implementation based on SENTRY_DSN.
 */
export function buildErrorReporter(): ErrorReporter {
  if (!env.SENTRY_DSN && !env.SENTRY_SPOTLIGHT) return new NoopErrorReporter();
  return new SentryErrorReporter();
}
