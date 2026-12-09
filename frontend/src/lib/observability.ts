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

const MAX_SCRUB_DEPTH = 6;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function scrubValue(value: unknown, depth: number, seen: WeakMap<object, unknown>): unknown {
  if (depth >= MAX_SCRUB_DEPTH || typeof value !== "object" || value === null) return value;
  if (seen.has(value)) return seen.get(value);

  if (Array.isArray(value)) {
    seen.set(value, "[Circular]");
    const scrubbed = value.map((item) => scrubValue(item, depth + 1, seen));
    seen.set(value, scrubbed);
    return scrubbed;
  }

  if (isPlainRecord(value)) {
    seen.set(value, "[Circular]");
    const scrubbed = scrubObject(value, depth + 1, seen);
    seen.set(value, scrubbed);
    return scrubbed;
  }

  return value;
}

function scrubObject(
  record: Record<string, unknown>,
  depth: number,
  seen: WeakMap<object, unknown>,
): Record<string, unknown> {
  const scrubbed: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    scrubbed[key] = SENSITIVE_KEYS.has(key.toLowerCase())
      ? "[Filtered]"
      : scrubValue(value, depth, seen);
  }
  return scrubbed;
}

function scrubRecord(record: Record<string, unknown>): Record<string, unknown> {
  const seen = new WeakMap<object, unknown>();
  seen.set(record, "[Circular]");
  const scrubbed = scrubObject(record, 0, seen);
  seen.set(record, scrubbed);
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

export type SocketDirection = "in" | "out" | "lifecycle";

/**
 * Builds a sanitized websocket breadcrumb payload (never includes raw payloads or tokens).
 */
export function buildSocketBreadcrumb(
  direction: SocketDirection,
  event: string,
  data?: Record<string, string | number | boolean>,
) {
  const prefix = direction === "out" ? "→" : direction === "in" ? "←" : "•";
  return {
    category: "websocket",
    level: event === "connect_error" ? ("error" as const) : ("info" as const),
    message: `${prefix} ${event}`,
    data: { direction, event, ...data },
  };
}

/**
 * Records a Socket.IO lifecycle or event breadcrumb in Sentry without exposing payloads.
 */
export function recordSocketBreadcrumb(
  direction: SocketDirection,
  event: string,
  data?: Record<string, string | number | boolean>,
): void {
  Sentry.addBreadcrumb(buildSocketBreadcrumb(direction, event, data));
}

/**
 * Reports an unexpected frontend error to Sentry when eligible.
 */
export function captureFrontendError(error: unknown, context?: Record<string, unknown>): void {
  if (!shouldReportFrontendError(error)) return;
  Sentry.captureException(error, context ? { extra: context } : undefined);
}
