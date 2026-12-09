import * as Sentry from "@sentry/react";
import { ApiError } from "../model/api/http";

const SENSITIVE_KEYS = new Set(["authorization", "cookie", "token", "playertoken", "password"]);

/**
 * Parses a sample rate string into a finite number in [0, 1], or returns fallback.
 */
export function parseSampleRate(raw: string | undefined, fallback = 0): number {
  if (!raw) return fallback;
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) return fallback;
  return parsed;
}

/**
 * Builds tracePropagationTargets for Sentry browser tracing.
 */
export function buildTracePropagationTargets(apiUrl: string): (string | RegExp)[] {
  const trimmed = apiUrl.trim().replace(/\/+$/, "");
  return trimmed ? [/^\//, trimmed] : [/^\//];
}

/**
 * Filters out expected client/network errors (4xx and offline status 0)
 * so free-tier Sentry quota is reserved for 5xx and unexpected JS errors.
 */
export function shouldReportFrontendError(error: unknown): boolean {
  if (error instanceof ApiError && error.status < 500) return false;
  return true;
}

function scrubRecord(record: Record<string, unknown>): Record<string, unknown> {
  const scrubbed: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    scrubbed[key] = SENSITIVE_KEYS.has(key.toLowerCase()) ? "[Filtered]" : value;
  }
  return scrubbed;
}

/**
 * Redacts sensitive headers and extra fields from an outgoing frontend Sentry event.
 */
export function scrubFrontendEvent<
  T extends { request?: { headers?: Record<string, unknown> }; extra?: Record<string, unknown> },
>(event: T): T {
  const copy = { ...event };
  if (copy.request?.headers) {
    copy.request = {
      ...copy.request,
      headers: scrubRecord(copy.request.headers),
    };
  }
  if (copy.extra) {
    copy.extra = scrubRecord(copy.extra);
  }
  return copy;
}

/**
 * Initializes Sentry in the browser when VITE_SENTRY_DSN is configured.
 * Omits Session Replay to keep the bundle lightweight and preserve free-tier quota.
 */
export function initFrontendObservability(): boolean {
  const dsn = import.meta.env.VITE_SENTRY_DSN?.trim();
  const spotlight = import.meta.env.VITE_SENTRY_SPOTLIGHT?.trim();
  if (!dsn && !spotlight) return false;

  const tracesSampleRate = parseSampleRate(import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE, 0);

  Sentry.init({
    dsn: dsn || undefined,
    ...(spotlight ? { spotlight } : {}),
    environment: import.meta.env.VITE_SENTRY_ENVIRONMENT?.trim() || import.meta.env.MODE,
    integrations: tracesSampleRate > 0 ? [Sentry.browserTracingIntegration()] : [],
    tracesSampleRate,
    tracePropagationTargets: buildTracePropagationTargets(import.meta.env.VITE_API_URL ?? ""),
    beforeSend: (event) => scrubFrontendEvent(event),
  });

  return true;
}

/**
 * Reports an unexpected frontend error to Sentry when eligible.
 */
export function captureFrontendError(error: unknown, context?: Record<string, unknown>): void {
  if (!shouldReportFrontendError(error)) return;
  Sentry.captureException(error, context ? { extra: context } : undefined);
}
