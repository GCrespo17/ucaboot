import { io } from "socket.io-client";
import { API_URL } from "../api/config";
import { getAccessToken } from "../auth/supabase";
import { useParticipantStore } from "../participant/useParticipantStore";
import type { QuestionData, RoundResult, FinalResult } from "../participant/participantReducer";

export type RoomPhase = "lobby" | "question" | "reveal" | "final" | "closed";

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



function syncParticipantStateFromRoom(roomSnapshot: Record<string, unknown> | null | undefined) { 
  if (!roomSnapshot) return; 
  
  const phase = (roomSnapshot.phase as string) || '';
  
  console.log(`[Socket Sync] Sincronizando estado. Fase del servidor: "${phase}"`); 
  
  // 1. Si el juego ya terminó mientras estabas offline -> Mostrar Pantalla Final 
  if (phase === 'final' || phase === 'closed') { 
    const resData = ( roomSnapshot.finalResult || roomSnapshot.result || roomSnapshot.playerResult || roomSnapshot ) as Record<string, unknown>;

    const state = useParticipantStore.getState(); 
    const fallbackScore = state.lastRoundResult?.totalScore || 0; 
    const fallbackRank = state.lastRoundResult?.rank || 1;

    useParticipantStore.getState().dispatch({ 
      type: 'GAME_OVER', 
      payload: { 
        totalScore: (resData.totalScore ?? resData.score ?? resData.playerScore ?? fallbackScore) as number,
        finalRank: (resData.finalRank ?? resData.rank ?? resData.playerRank ?? fallbackRank) as number, 
        totalPlayers: (resData.totalPlayers ?? 1) as number,
      }, 
    }); 
    return; 
  } 
  
  // 2. Si la ronda se cerró y está en revelación de resultados -> Mostrar Resultado de Ronda 
  if (phase === 'reveal') { 
    const roundData = (roomSnapshot.playerResult || roomSnapshot.result || roomSnapshot) as Record<string, unknown>;
    if (roundData && typeof roundData.isCorrect === 'boolean') { 
      useParticipantStore.getState().dispatch({ 
        type: 'ROUND_RESULT', 
        payload: { 
          isCorrect: roundData.isCorrect, 
          scoreGained: (roundData.scoreGained ?? 0) as number, 
          totalScore: (roundData.totalScore ?? 0) as number, 
          rank: (roundData.rank ?? 1) as number, 
        }, 
      }); 
    } 
    return; 
  } 
  
  // 3. Si hay una nueva pregunta activa que no se había visto 
  if (phase === 'question' && roomSnapshot.question) { 
    useParticipantStore.getState().dispatch({ 
      type: 'QUESTION_OPEN', 
      payload: roomSnapshot.question as unknown as QuestionData, 
    }); 
    return;
  } 
}



socket.on('connect', () => { 
  const { pin, nickname, playerToken } = useParticipantStore.getState(); 
  
  if (pin && nickname) { 
    console.log('⚡ [Socket] Reconectado. Re-vinculando jugador con token...');

    socket.emit( 
      'player:join', 
      { pin, nickname, token: playerToken || undefined }, 
      (response?: { ok?: boolean; token?: string; playerId?: string; room?: Record<string, unknown>; error?: unknown }) => { 
        if (response && response.ok !== false) { 
          console.log('[Socket] Reconexión exitosa en el backend.'); 
          const roomSnapshot = response.room; 
          syncParticipantStateFromRoom(roomSnapshot);
        } else { 
          console.warn('[Socket] El servidor no pudo re-vincular la sesión:', response?.error);
        }
        useParticipantStore.getState().dispatch({ type: 'SET_RECONNECTING', payload: false }); 
      } 
    ); 
  } else { 
    useParticipantStore.getState().dispatch({ type: 'SET_RECONNECTING', payload: false }); 
  } 
});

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
      payload: data as unknown as QuestionData, 
    }); 
  }); 
  
  socket.on('round:result', (data) => { 
    useParticipantStore.getState().dispatch({ 
      type: 'ROUND_RESULT', 
      payload: data as unknown as RoundResult, 
    }); 
  }); 
  
  socket.on('game:over', (data) => { 
    useParticipantStore.getState().dispatch({ 
      type: 'GAME_OVER', 
      payload: data as unknown as FinalResult, 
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

  const currentToken = useParticipantStore.getState().playerToken;

  socket.emit(
    'player:join', 
    { pin, nickname, token: currentToken || undefined },
  (response?: { ok?: boolean; token?: string; playerId?: string; room?: Record<string, unknown>; error?: unknown }) => {
    if (response && response.ok !== false) {
      const token = response.token; 
      const playerId = response.playerId; 
      const roomSnapshot = response.room;

      useParticipantStore.getState().dispatch({ 
        type: 'JOIN_ROOM', 
        payload: { pin, nickname, playerToken: token, playerId}, 
      }); 

      syncParticipantStateFromRoom(roomSnapshot);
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

  } 
};

export const emitLeaveRoom = () => { 
  useParticipantStore.getState().dispatch({ type: 'LEAVE_ROOM' }); 
  
  if (socket.connected) { 
    socket.emit('player:leave'); 
    socket.disconnect(); 
  } 
};