export interface SentryConfig {
  readonly dsn?: string;
  readonly spotlight?: string;
  readonly environment: string;
  readonly tracesSampleRate: number;
  readonly release?: string;
}

const SENSITIVE_KEYS = new Set([
  "authorization",
  "cookie",
  "set-cookie",
  "token",
  "playertoken",
  "password",
  "secret",
  "apikey",
  "supabase_service_role_key",
]);

function isHealthPath(value: unknown): boolean {
  return typeof value === "string" && value.includes("/api/health");
}

/**
 * Returns true when a transaction corresponds to the platform health-check route
 * so it can be excluded from tracing and preserve free-tier quota.
 */
export function isHealthCheckTransaction(
  name: string | undefined,
  attributes?: Record<string, unknown>,
): boolean {
  if (isHealthPath(name)) return true;
  if (!attributes) return false;
  return (
    isHealthPath(attributes["url.path"]) ||
    isHealthPath(attributes["http.target"]) ||
    isHealthPath(attributes["http.route"])
  );
}

/**
 * Computes the effective trace sample rate for a Sentry transaction.
 */
export function sampleTrace(
  tracesSampleRate: number,
  context: { name?: string; attributes?: Record<string, unknown> },
): number {
  if (tracesSampleRate <= 0) return 0;
  if (isHealthCheckTransaction(context.name, context.attributes)) return 0;
  return tracesSampleRate;
}

/**
 * Returns a shallow copy of a record with sensitive credential/token fields redacted.
 */
export function scrubRecord(record: Record<string, unknown>): Record<string, unknown> {
  const scrubbed: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    scrubbed[key] = SENSITIVE_KEYS.has(key.toLowerCase()) ? "[Filtered]" : value;
  }
  return scrubbed;
}

/**
 * Redacts sensitive headers and extra fields from an outgoing Sentry event.
 */
export function scrubSentryEvent<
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
 * Builds Sentry.init options enforcing no PII and health-check exclusion.
 */
export function buildSentryInitOptions(config: SentryConfig) {
  return {
    dsn: config.dsn || undefined,
    ...(config.spotlight ? { spotlight: config.spotlight } : {}),
    environment: config.environment,
    release: config.release,
    sendDefaultPii: false,
    tracesSampler: (samplingContext: { name?: string; attributes?: unknown }) =>
      sampleTrace(config.tracesSampleRate, {
        name: samplingContext.name,
        attributes: samplingContext.attributes as Record<string, unknown> | undefined,
      }),
    beforeSend: <T extends { request?: { headers?: Record<string, unknown> }; extra?: Record<string, unknown> }>(
      event: T,
    ) => scrubSentryEvent(event),
  };
}
