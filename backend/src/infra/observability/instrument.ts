import * as Sentry from "@sentry/node";
import { env } from "../../config/env.js";
import { buildSentryInitOptions } from "./sentryOptions.js";

if (env.SENTRY_DSN) {
  Sentry.init(
    buildSentryInitOptions({
      dsn: env.SENTRY_DSN,
      environment: env.SENTRY_ENVIRONMENT,
      tracesSampleRate: env.SENTRY_TRACES_SAMPLE_RATE,
      release: env.SENTRY_RELEASE || env.RENDER_GIT_COMMIT || undefined,
    }),
  );
}
