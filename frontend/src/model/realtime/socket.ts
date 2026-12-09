import { io } from "socket.io-client";
import { recordSocketBreadcrumb } from "../../lib/observability";
import { API_URL } from "../api/config";
import { getAccessToken } from "../auth/supabase";
import { useParticipantStore } from "../participant/useParticipantStore";
import type {
  Ack,
  PlayerAnswerAck,
  PlayerFinalResult,
  PlayerJoinResult,
  PlayerLeaveAck,
  PlayerQuestionView,
  PlayerRoomSnapshot,
  PlayerRoundResult,
} from "../types/room";

// Connects to the backend (same origin, or VITE_API_URL if it's on another domain).
// The host sends their Supabase access token in the handshake; participants have none.

const socketTarget = API_URL && !API_URL.includes("example.com") ? API_URL : undefined;

export const socket = io(socketTarget, {
  autoConnect: false,
  transports: ["websocket"],
  auth: (cb) => {
    void getAccessToken().then((token) => cb({ token }));
  },
});

socket.on("connect", () => recordSocketBreadcrumb("lifecycle", "connect"));
socket.on("disconnect", (reason) => recordSocketBreadcrumb("lifecycle", "disconnect", { reason }));
socket.on("connect_error", (error) =>
  recordSocketBreadcrumb("lifecycle", "connect_error", { message: error.message }),
);
socket.onAny((event) => recordSocketBreadcrumb("in", event));
socket.onAnyOutgoing((event) => {
  if (typeof event === "string") recordSocketBreadcrumb("out", event);
});

const ACK_TIMEOUT_MS = 10_000;
const TOKEN_STORAGE_KEY = "ucaboot:playerToken";

const JOIN_ERROR_MESSAGES: Record<string, string> = {
  PIN_INVALID: "El PIN debe ser un número de 6 dígitos.",
  PIN_NOT_FOUND: "El PIN ingresado no existe o la sala ya cerró.",
  GAME_ALREADY_STARTED: "La partida ya comenzó.",
  NICKNAME_INVALID: "El apodo debe tener entre 2 y 20 caracteres.",
  NICKNAME_TAKEN: "El apodo ya está en uso en esta sala.",
  ROOM_FULL: "La sala alcanzó el máximo de participantes.",
  ALREADY_IN_OTHER_ROOM: "Ya estás unido a otra sala en lobby.",
  PLAYER_KICKED: "El anfitrión te ha expulsado de la sala.",
  ROOM_CLOSED: "La sala ya ha sido cerrada.",
  TOKEN_INVALID: "Tu sesión en la sala expiró.",
  RATE_LIMITED: "Demasiados intentos fallidos. Por favor, espera unos momentos.",
};

function readStoredToken(): string | undefined {
  try {
    return sessionStorage.getItem(TOKEN_STORAGE_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

function saveStoredToken(token: string) {
  try {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // ignore storage errors
  }
}

export function clearStoredToken() {
  try {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function hydrateFromSnapshot(room: PlayerRoomSnapshot) {
  const { dispatch } = useParticipantStore.getState();
  dispatch({
    type: "JOIN_ROOM",
    payload: { pin: room.pin, nickname: room.nickname },
  });
  if (room.phase === "question" && room.question) {
    dispatch({ type: "QUESTION_OPEN", payload: room.question });
    if (room.question.answered) {
      dispatch({ type: "SUBMIT_ANSWER", payload: { optionId: "" } });
    }
  } else if (room.phase === "reveal" && room.result) {
    dispatch({ type: "ROUND_RESULT", payload: room.result });
  } else if (room.phase === "final" && room.final) {
    dispatch({ type: "GAME_OVER", payload: room.final });
  }
}

/* Registra los escuchadores de eventos emitidos por el servidor
y actualiza el reducer de Zustand del participante (docs/contrato-eventos.md). */
export const setupParticipantSocketListeners = () => {
  const onQuestionOpened = (data: PlayerQuestionView) => {
    useParticipantStore.getState().dispatch({
      type: "QUESTION_OPEN",
      payload: data,
    });
  };

  const onRoundResult = (data: PlayerRoundResult) => {
    useParticipantStore.getState().dispatch({
      type: "ROUND_RESULT",
      payload: data,
    });
  };

  const onGameOver = (data: PlayerFinalResult) => {
    useParticipantStore.getState().dispatch({
      type: "GAME_OVER",
      payload: data,
    });
  };

  const onRoomClosed = () => {
    clearStoredToken();
    useParticipantStore.getState().dispatch({ type: "RESET_GAME" });
  };

  const onPlayerKicked = (data?: { reason?: string }) => {
    clearStoredToken();
    useParticipantStore.getState().dispatch({
      type: "PLAYER_KICKED",
      payload: data,
    });
    socket.disconnect();
  };

  socket.on("question:opened", onQuestionOpened);
  socket.on("round:result", onRoundResult);
  socket.on("game:over", onGameOver);
  socket.on("room:closed", onRoomClosed);
  socket.on("player:kicked", onPlayerKicked);

  return () => {
    socket.off("question:opened", onQuestionOpened);
    socket.off("round:result", onRoundResult);
    socket.off("game:over", onGameOver);
    socket.off("room:closed", onRoomClosed);
    socket.off("player:kicked", onPlayerKicked);
  };
};

/* Funciones para emitir acciones hacia el backend */
export const emitJoinRoom = (
  pin: string,
  nickname: string,
): Promise<{ ok: true } | { ok: false; code: string; message: string }> => {
  if (!socket.connected) {
    socket.connect();
  }

  return new Promise((resolve) => {
    const token = readStoredToken();
    socket.timeout(ACK_TIMEOUT_MS).emit(
      "player:join",
      { pin, nickname, ...(token ? { token } : {}) },
      (err: Error | null, response?: Ack<PlayerJoinResult>) => {
        if (err || !response) {
          resolve({ ok: false, code: "TIMEOUT", message: "No se pudo conectar con la sala. Intenta de nuevo." });
          return;
        }
        if (response.ok) {
          saveStoredToken(response.data.token);
          hydrateFromSnapshot(response.data.room);
          resolve({ ok: true });
          return;
        }
        resolve({
          ok: false,
          code: response.error.code,
          message: JOIN_ERROR_MESSAGES[response.error.code] ?? response.error.message ?? "No se pudo unir a la sala.",
        });
      },
    );
  });
};

export const emitResumeRoom = (): Promise<{ ok: true } | { ok: false; code: string; message: string }> => {
  const token = readStoredToken();
  if (!token) {
    return Promise.resolve({ ok: false, code: "TOKEN_INVALID", message: JOIN_ERROR_MESSAGES.TOKEN_INVALID });
  }
  if (!socket.connected) {
    socket.connect();
  }

  return new Promise((resolve) => {
    socket.timeout(ACK_TIMEOUT_MS).emit(
      "player:resume",
      { token },
      (err: Error | null, response?: Ack<PlayerJoinResult>) => {
        if (err || !response) {
          resolve({ ok: false, code: "TIMEOUT", message: "No se pudo reconectar con la sala." });
          return;
        }
        if (response.ok) {
          saveStoredToken(response.data.token);
          hydrateFromSnapshot(response.data.room);
          resolve({ ok: true });
          return;
        }
        if (response.error.code === "PLAYER_KICKED") {
          clearStoredToken();
          useParticipantStore.getState().dispatch({ type: "PLAYER_KICKED" });
        } else if (response.error.code === "ROOM_CLOSED" || response.error.code === "TOKEN_INVALID") {
          clearStoredToken();
          useParticipantStore.getState().dispatch({ type: "RESET_GAME" });
        }
        resolve({
          ok: false,
          code: response.error.code,
          message: JOIN_ERROR_MESSAGES[response.error.code] ?? response.error.message ?? "No se pudo reconectar.",
        });
      },
    );
  });
};

export const emitLeaveRoom = (): Promise<{ ok: true } | { ok: false; code: string }> => {
  if (!socket.connected) {
    clearStoredToken();
    useParticipantStore.getState().dispatch({ type: "LEAVE_ROOM" });
    return Promise.resolve({ ok: true });
  }

  return new Promise((resolve) => {
    socket.timeout(ACK_TIMEOUT_MS).emit(
      "player:leave",
      {},
      (err: Error | null, response?: Ack<PlayerLeaveAck>) => {
        if (err || !response) {
          resolve({ ok: false, code: "TIMEOUT" });
          return;
        }
        if (response.ok) {
          clearStoredToken();
          useParticipantStore.getState().dispatch({ type: "LEAVE_ROOM" });
          socket.disconnect();
          resolve({ ok: true });
          return;
        }
        resolve({ ok: false, code: response.error.code });
      },
    );
  });
};

export const emitSubmitAnswer = (optionId: string) => {
  const state = useParticipantStore.getState();
  if (state.status !== "pregunta" || !state.currentQuestion) return;

  const { questionIndex } = state.currentQuestion;
  socket.timeout(ACK_TIMEOUT_MS).emit(
    "player:answer",
    { questionIndex, optionId },
    (err: Error | null, response?: Ack<PlayerAnswerAck>) => {
      if (!err && response?.ok) {
        useParticipantStore.getState().dispatch({
          type: "SUBMIT_ANSWER",
          payload: { optionId },
        });
      }
    },
  );
};
