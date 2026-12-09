import { createBrowserRouter, Navigate } from "react-router-dom";
import { AccountView } from "../features/account/AccountView";
import { LoginView } from "../features/auth/LoginView";
import { RegisterView } from "../features/auth/RegisterView";
import { ResetPasswordRequestView } from "../features/auth/ResetPasswordRequestView";
import { ResetPasswordView } from "../features/auth/ResetPasswordView";
import { GameDetailView } from "../features/history/GameDetailView";
import { HistoryView } from "../features/history/HistoryView";
import { HomeView } from "../features/home/HomeView";
import { LibraryView } from "../features/library/LibraryView";
import { QuizDetailView } from "../features/library/QuizDetailView";
import { LobbyView } from "../features/lobby/LobbyView";
import { PreviewView } from "../features/preview/PreviewView";
import { RedirectIfHost, RequireHost } from "./guards";
import { HostLayout } from "./layouts/HostLayout";
import { PublicLayout } from "./layouts/PublicLayout";
import { NotFoundPage } from "./NotFoundPage";
import { RouteErrorBoundary } from "./RouteErrorBoundary";
import { ParticipantContainer } from "../views/participant/ParticipantContainer";

// Cada pantalla tiene su ruta aquí. PendingPage marca las rutas cuya pantalla todavía no existe.
// Las rutas del anfitrión (/anfitrion/*) exigen sesión; /login y /registro solo se muestran sin ella.
export const router = createBrowserRouter([
  {
    errorElement: <RouteErrorBoundary />,
    children: [
      {
        element: <PublicLayout />,
        children: [
          { path: "/", element: <HomeView /> },
          {
            element: <RedirectIfHost />,
            children: [
              { path: "/login", element: <LoginView /> },
              { path: "/registro", element: <RegisterView /> },
              { path: "/recuperar", element: <ResetPasswordRequestView /> },
            ],
          },
          // HU-1.4: el enlace del correo abre una sesión de recuperación. Esta pantalla va fuera de
          // RedirectIfHost, porque esa sesión llevaría al panel antes de elegir la contraseña nueva.
          { path: "/recuperar/nueva", element: <ResetPasswordView /> },
          { path: "/jugar", element: <ParticipantContainer /> },
        ],
      },
      {
        path: "/anfitrion",
        element: <RequireHost />,
        children: [
          {
            element: <HostLayout />,
            children: [
              { index: true, element: <Navigate to="cuestionarios" replace /> },
              { path: "cuestionarios", element: <LibraryView /> },
              { path: "cuestionarios/:quizId", element: <QuizDetailView /> },
              { path: "cuestionarios/:quizId/vista-previa", element: <PreviewView /> },
              { path: "historial", element: <HistoryView /> },
              { path: "historial/:gameId", element: <GameDetailView /> },
              { path: "sala/:pin", element: <LobbyView /> },
              { path: "cuenta", element: <AccountView /> },
            ],
          },
        ],
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);
