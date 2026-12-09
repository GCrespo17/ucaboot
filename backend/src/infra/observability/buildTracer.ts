import { env } from "../../config/env.js";
import type { Tracer } from "../../domain/ports/Tracer.js";
import { NoopTracer } from "./noopTracer.js";
import { SentryTracer } from "./sentryTracer.js";

/**
 * Selects the Tracer implementation based on SENTRY_DSN / SENTRY_SPOTLIGHT.
 */
export function buildTracer(): Tracer {
  if (!env.SENTRY_DSN && !env.SENTRY_SPOTLIGHT) return new NoopTracer();
  return new SentryTracer();
}
