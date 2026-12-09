import { useEffect } from "react";
import { isRouteErrorResponse, useRouteError } from "react-router-dom";
import { captureFrontendError } from "../lib/observability";
import { ErrorFallback } from "./ErrorFallback";

export function RouteErrorBoundary() {
  const error = useRouteError();

  useEffect(() => {
    if (isRouteErrorResponse(error) && error.status < 500) return;
    captureFrontendError(error, { source: "router" });
  }, [error]);

  return <ErrorFallback onReset={() => window.location.reload()} />;
}
