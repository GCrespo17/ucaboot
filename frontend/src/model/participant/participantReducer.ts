export type ParticipantStatus = 
    | 'esperando' // En el lobby tras ingresar PIN y apodo 
    | 'pregunta' // Pregunta activa en la pantalla del móvil 
    | 'respondí' // Respuesta enviada, esperando que cierre el tiempo 
    | 'resultado' // Resultado de la ronda (puntos y posición) 
    | 'final' // Pantalla final con posición y resumen de partida 
    | 'expulsado' // Expulsado de la sala por el anfitrión
    | 'abandonó'; // Salida voluntaria de la sala

    export interface QuestionData { 
        questionIndex: number; 
        totalQuestions: number; 
        timeLimit: number; 
        closesAt: number;
    } 
    
    export interface RoundResult { 
        isCorrect: boolean; 
        scoreGained: number; 
        totalScore: number; 
        rank: number; 
    } 
    
    export interface FinalResult { 
        totalScore: number; 
        finalRank: number; 
        totalPlayers: number; 
    } 
    
    export interface ParticipantState { 
        status: ParticipantStatus; 
        pin: string | null; 
        nickname: string | null; 
        playerToken: string | null;
        playerId: string | null;
        currentQuestion: QuestionData | null; 
        selectedOptionId: string | null; 
        lastRoundResult: RoundResult | null; 
        finalResult: FinalResult | null; 
        kickReason?: string; 
        isReconnecting?: boolean;
    } 
    
    export const initialParticipantState: ParticipantState = { 
        status: 'esperando', 
        pin: null, 
        nickname: null, 
        playerToken: null, 
        playerId: null, 
        currentQuestion: null, 
        selectedOptionId: null, 
        lastRoundResult: null, 
        finalResult: null, 
        kickReason: undefined, 
        isReconnecting: false,
    };
    
    export type ParticipantAction = 
        | { type: 'JOIN_ROOM'; payload: { pin: string; nickname: string; playerToken?: string; playerId?: string } } 
        | { type: 'QUESTION_OPEN'; payload: QuestionData } 
        | { type: 'SUBMIT_ANSWER'; payload: { optionId: string } } 
        | { type: 'ROUND_RESULT'; payload: RoundResult } 
        | { type: 'GAME_OVER'; payload: FinalResult } 
        | { type: 'PLAYER_KICKED'; payload?: { reason?: string } } 
        | { type: 'LEAVE_ROOM' } 
        | { type: 'SET_RECONNECTING'; payload: boolean } 
        | { type: 'RESET_GAME' 
    }; 
    
    export function participantReducer( 
        state: ParticipantState, 
        action: ParticipantAction 
    ): ParticipantState { 
        switch (action.type) { 

            case 'JOIN_ROOM': 
                return { 
                    ...state, 
                    status: state.status === 'esperando' ? 'esperando' : state.status,
                    pin: action.payload.pin, 
                    nickname: action.payload.nickname, 
                    playerToken: action.payload.playerToken || state.playerToken, 
                    playerId: action.payload.playerId || state.playerId, 
                }; 

            case 'QUESTION_OPEN': 
                return { 
                    ...state, 
                    status: 'pregunta', 
                    currentQuestion: action.payload, 
                    selectedOptionId: null, 
                };
                
            case 'SUBMIT_ANSWER': 
                if (state.status !== 'pregunta') return state; 
                return { 
                    ...state,
                    status: 'respondí', 
                    selectedOptionId: action.payload.optionId, 
                }; 
            
            case 'ROUND_RESULT': 
                return { 
                    ...state, 
                    status: 'resultado', 
                    lastRoundResult: action.payload, 
                }; 
                
            case 'GAME_OVER': 
                return { 
                    ...state, 
                    status: 'final', 
                    finalResult: action.payload, 
                }; 

            case 'PLAYER_KICKED': 
                return { 
                    ...state, 
                    status: 'expulsado', 
                    kickReason: action.payload?.reason || 'El anfitrión te ha expulsado de la sala.', 
                    isReconnecting: false,
                }; 
                
            case 'LEAVE_ROOM': 
                return { 
                    ...state, 
                    status: 'abandonó', 
                    isReconnecting: false,
                }; 
                
            case 'SET_RECONNECTING': 
                return { 
                    ...state, 
                    isReconnecting: action.payload, 
                };
            
            case 'RESET_GAME': 
                return initialParticipantState; 
            
            default: return state; 
        } 
    }