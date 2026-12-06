import { io } from "socket.io-client";
import { API_URL } from "../api/config";
import { getAccessToken } from "../auth/supabase";
import { useParticipantStore } from "../participant/useParticipantStore";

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

function parseBackendError(error: any): string { 
  if (!error) return 'El PIN ingresado no existe o la sala ya cerró.'; 
  
  const code = typeof error === 'object' ? error.code : error; 
  const message = typeof error === 'object' ? error.message : undefined; 
  
  if (code && ERROR_TRANSLATIONS[code]) { 
    return ERROR_TRANSLATIONS[code]; 
  } 
  if (message && message !== code) { 
    return message; 
  } 
  
  return 'El PIN ingresado no existe o la sala ya cerró.'; 
}


function syncParticipantStateFromRoom(roomSnapshot: any) { 
  if (!roomSnapshot) return; 
  
  const phase: RoomPhase = roomSnapshot.phase;
  
  console.log(`[Socket Sync] Sincronizando estado. Fase del servidor: "${phase}"`); 
  
  // 1. Si el juego ya terminó mientras estabas offline -> Mostrar Pantalla Final 
  if (phase === 'final' || phase === 'closed') { 
    const resData = roomSnapshot.finalResult || roomSnapshot.result || roomSnapshot.playerResult || roomSnapshot;

    const state = useParticipantStore.getState(); 
    const fallbackScore = state.lastRoundResult?.totalScore || 0; 
    const fallbackRank = state.lastRoundResult?.rank || 1;

    useParticipantStore.getState().dispatch({ 
      type: 'GAME_OVER', 
      payload: { 
        totalScore: resData.totalScore ?? resData.score ?? resData.playerScore ?? fallbackScore, 
        finalRank: resData.finalRank ?? resData.rank ?? resData.playerRank ?? fallbackRank, 
        totalPlayers: resData.totalPlayers ?? 1,
      }, 
    }); 
    return; 
  } 
  
  // 2. Si la ronda se cerró y está en revelación de resultados -> Mostrar Resultado de Ronda 
  if (phase === 'reveal') { 
    const roundData = roomSnapshot.playerResult || roomSnapshot.result || roomSnapshot;
    if (roundData && typeof roundData.isCorrect === 'boolean') { 
      useParticipantStore.getState().dispatch({ 
        type: 'ROUND_RESULT', 
        payload: { 
          isCorrect: roundData.isCorrect, 
          scoreGained: roundData.scoreGained ?? 0, 
          totalScore: roundData.totalScore ?? 0, 
          rank: roundData.rank ?? 1, 
        }, 
      }); 
    } 
    return; 
  } 
  
  // 3. Si hay una nueva pregunta activa que no se había visto 
  if (phase === 'question' && roomSnapshot.question) { 
    useParticipantStore.getState().dispatch({ 
      type: 'QUESTION_OPEN', 
      payload: roomSnapshot.question, 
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
      (response?: { ok?: boolean; token?: string; playerId?: string; room?: any; error?: any }) => { 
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

  const currentToken = useParticipantStore.getState().playerToken;

  socket.emit(
    'player:join', 
    { pin, nickname, token: currentToken || undefined },
  (response?: { ok?: boolean; token?: string; playerId?: string; room?: any; error?: any }) => {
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