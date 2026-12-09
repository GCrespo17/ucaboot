import * as Sentry from "@sentry/react";
import { RouterProvider } from "react-router-dom";
import { AppProviders } from "./app/AppProviders";
import { ErrorFallback } from "./app/ErrorFallback";
import { router } from "./app/router";

export default function App() {
  return (
    <Sentry.ErrorBoundary fallback={({ resetError }) => <ErrorFallback onReset={resetError} />}>
      <AppProviders>
        <RouterProvider router={router} />
      </AppProviders>
    </Sentry.ErrorBoundary>
  );
}
