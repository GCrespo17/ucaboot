import { sentryVitePlugin } from "@sentry/vite-plugin";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ command, mode }) => {
  // Build and Vitest (mode "test") don't start the dev server, so they don't need its port
  if (command === "build") {
    const sentryOrg = process.env.SENTRY_ORG;
    const sentryProject = process.env.SENTRY_PROJECT;
    const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN;

    if (sentryOrg && sentryProject && sentryAuthToken) {
      return {
        build: { sourcemap: "hidden" },
        plugins: [
          react(),
          sentryVitePlugin({
            org: sentryOrg,
            project: sentryProject,
            authToken: sentryAuthToken,
            telemetry: false,
            sourcemaps: { filesToDeleteAfterUpload: ["./dist/**/*.map"] },
          }),
        ],
      };
    }

    return { plugins: [react()] };
  }

  if (mode === "test") return { plugins: [react()] };

  // Dev server behind nginx, which routes /api, /socket.io and /auth/v1
  const env = loadEnv(mode, process.cwd(), ''); 
  const port = Number(env.FRONTEND_PORT || process.env.FRONTEND_PORT);
  if (!port) throw new Error("FRONTEND_PORT must be set");

  return {
    plugins: [react()],
    server: { host: true, port, strictPort: true },
  };
});
