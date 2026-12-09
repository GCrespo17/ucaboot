import * as Sentry from "@sentry/node";
import { env } from "../../config/env.js";
import { buildSentryInitOptions } from "./sentryOptions.js";

if (env.SENTRY_DSN || env.SENTRY_SPOTLIGHT) {
  Sentry.init(
    buildSentryInitOptions({
      dsn: env.SENTRY_DSN || undefined,
      spotlight: env.SENTRY_SPOTLIGHT || undefined,
      environment: env.SENTRY_ENVIRONMENT,
      tracesSampleRate: env.SENTRY_TRACES_SAMPLE_RATE,
      release: env.SENTRY_RELEASE || env.RENDER_GIT_COMMIT || undefined,
    }),
  );
}
