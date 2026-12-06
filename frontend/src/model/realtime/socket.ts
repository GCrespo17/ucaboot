import { io } from "socket.io-client";
import { API_URL } from "../api/config";
import { getAccessToken } from "../auth/supabase";
import { useParticipantStore } from "../participant/useParticipantStore";

// Connects to the backend (same origin, or VITE_API_URL if it's on another domain).
// The host sends their Supabase access token in the handshake; participants have none.

const socketTarget = API_URL && !API_URL.includes("example.com") ? API_URL : undefined;

export const socket = io(socketTarget, {
  autoConnect: false,
  transports: ['websocket'],
  auth: (cb) => {
    void getAccessToken().then((token) => cb({ token }));
  },
});

const ERROR_TRANSLATIONS: Record<string, string> = {
  PIN_NOT_FOUND: 'El PIN ingresado no existe o la sala ya cerró.', 
  PIN_INVALID: 'El PIN ingresado no es válido.', 
  RATE_LIMITED: 'Demasiados intentos fallidos. Por favor, espera unos momentos.', 
  NICKNAME_TAKEN: 'El apodo ya está en uso en esta sala.', 
  ROOM_CLOSED: 'La sala ya ha sido cerrada.',
};

interface BackendError {
  code?: string;
  message?: string;
}

function parseBackendError(error: unknown): string {
  const defaultMsg = 'El PIN ingresado no existe o la sala ya cerró.';
  if (!error) return defaultMsg;

  let code: string | undefined;
  let message: string | undefined;

  if (typeof error === 'object') {
    const errObj = error as BackendError;
    code = typeof errObj.code === 'string' ? errObj.code : undefined;
    message = typeof errObj.message === 'string' ? errObj.message : undefined;
  } else if (typeof error === 'string') {
    code = error;
  }

  if (code && code in ERROR_TRANSLATIONS) {
    return ERROR_TRANSLATIONS[code as keyof typeof ERROR_TRANSLATIONS];
  }

  if (message && message !== code) {
    return message;
  }

  return defaultMsg;
}




/* Registra los escuchadores de eventos emitidos por el servidor 
y actualiza el reducer de Zustand del participante. */ 
export const setupParticipantSocketListeners = () => { 
  // Limpia listeners previos para evitar ejecuciones duplicadas 
  socket.removeAllListeners('question:opened'); 
  socket.removeAllListeners('round:result'); 
  socket.removeAllListeners('game:over'); 
  socket.removeAllListeners('player:kicked');
  
  socket.on('question:opened', (data) => { 
    useParticipantStore.getState().dispatch({ 
      type: 'QUESTION_OPEN', 
      payload: data, 
    }); 
  }); 
  
  socket.on('round:result', (data) => { 
    useParticipantStore.getState().dispatch({ 
      type: 'ROUND_RESULT', 
      payload: data, 
    }); 
  }); 
  
  socket.on('game:over', (data) => { 
    useParticipantStore.getState().dispatch({ 
      type: 'GAME_OVER', 
      payload: data, 
    }); 
  }); 

  socket.on('player:kicked', (data?: { reason?: string }) => { 
    useParticipantStore.getState().dispatch({ 
      type: 'PLAYER_KICKED', 
      payload: data 
    }); 
    socket.disconnect(); 
  });
}; 

/* Funciones para emitir acciones hacia el backend */ 
export const emitJoinRoom = (pin: string, nickname: string, onError?: (errorMsg: string) => void) => { 
  setupParticipantSocketListeners();

  if (!socket.connected) { 
    socket.connect(); 
  } 

  socket.emit(
    'player:join', 
    { pin, nickname },
  (response?: { ok?: boolean; error?: unknown }) => {
    if (response && response.ok !== false) {
      useParticipantStore.getState().dispatch({ 
        type: 'JOIN_ROOM', 
        payload: { pin, nickname }, 
      }); 
    } else {
      const msg = parseBackendError(response?.error);

        if (onError) {
          onError(msg);
        }
    }
  });
  
  
}; 

export const emitSubmitAnswer = (optionId: string) => { 
  const state = useParticipantStore.getState(); 

  if (state.status === 'pregunta' && state.currentQuestion) { 
    const questionIndex = state.currentQuestion.questionIndex; 
    
    socket.emit('player:answer', { 
      questionIndex, 
      optionId, 
    }); 
    
    useParticipantStore.getState().dispatch({ 
      type: 'SUBMIT_ANSWER', 
      payload: { optionId }, 
    }); 

    console.log(`Respuesta enviada: Pregunta ${questionIndex}, Opción ${optionId}`);
  } 
};

export const emitLeaveRoom = () => { 
  useParticipantStore.getState().dispatch({ type: 'LEAVE_ROOM' }); 
  
  if (socket.connected) { 
    socket.emit('player:leave'); 
    socket.disconnect(); 
  } 
};