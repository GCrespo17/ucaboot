import React, {useEffect} from 'react';
import { useParticipantStore } from '../../model/participant/useParticipantStore'; 
import { socket, setupParticipantSocketListeners, emitSubmitAnswer } from '../../model/realtime/socket';

import { JoinScreen } from './JoinScreen'; 
import { LobbyScreen } from './LobbyScreen'; 
import { QuestionScreen } from './QuestionScreen'; 
import { SubmittedScreen } from './SubmittedScreen'; 
import { RoundResultScreen } from './RoundResultScreen'; 
import { GameOverScreen } from './GameOverScreen';
import { KickedScreen } from './KickedScreen';
import { LeftScreen } from './LeftScreen';
import { ReconnectingOverlay } from '../../components/participant/ReconnectingOverlay';

import { ThemeProvider } from "../../components/Themes/ThemeProvider";
import { BackgroundShapes } from '../../components/BackgroundShapes/BackgroundShapes';
import styles from './ParticipantContainer.module.css';

export const ParticipantContainer: React.FC = () => { 
    const { 
        status, 
        pin, 
        currentQuestion,
        selectedOptionId, 
        lastRoundResult, 
        finalResult,
        isReconnecting
    } = useParticipantStore();

    useEffect(() => { 
      // Conectar socket y activar escuchas de eventos al montar la vista 
      if (!socket.connected) { 
        socket.connect(); 
      } 
      setupParticipantSocketListeners(); 
 
      const handleOffline = () => { 
        console.log('[Network] El navegador pasó a Offline.'); 
        const currentStatus = useParticipantStore.getState().status; 
        if (currentStatus !== 'abandonó' && currentStatus !== 'expulsado') { 
          useParticipantStore.getState().dispatch({ type: 'SET_RECONNECTING', payload: true }); 
        } 
      };
      
      const handleOnline = () => { 
        console.log('[Network] El navegador recuperó señal (Online).'); 
        useParticipantStore.getState().dispatch({ type: 'SET_RECONNECTING', payload: false });
        
        if (!socket.connected) { 
          socket.connect(); 
        } 
      }; 
      
      // Registrar escuchadores del navegador 
      window.addEventListener('offline', handleOffline); 
      window.addEventListener('online', handleOnline); 
      
      // Escuchadores propios de Socket.IO 
      socket.on('disconnect', (reason) => { 
        const currentStatus = useParticipantStore.getState().status; 
        if (
           reason !== 'io client disconnect' && 
           currentStatus !== 'abandonó' && 
           currentStatus !== 'expulsado' 
          ) { 
            useParticipantStore.getState().dispatch({ type: 'SET_RECONNECTING', payload: true }); 
        } 
      }); 
        
      socket.on('connect', () => { 
        useParticipantStore.getState().dispatch({ type: 'SET_RECONNECTING', payload: false }); 
      }); 
      
      if (import.meta.env.DEV) { 
        (window as unknown as { useParticipantStore: typeof useParticipantStore }).useParticipantStore = useParticipantStore;
      } 
      
      return () => { 
        window.removeEventListener('offline', handleOffline); 
        window.removeEventListener('online', handleOnline); 
        socket.removeAllListeners('disconnect'); 
        socket.removeAllListeners('connect'); 
      };
    }, []);

    const renderCurrentView = () => { 

    if (status === 'expulsado') { 
      return <KickedScreen />; 
    }

    if (status === 'abandonó') { 
      return <LeftScreen />; 
    }

    // 1. Unirse (sin pin)
    if (status === 'esperando' && !pin) { 
        return<JoinScreen />;
    }
    
    // 2. Espera en Lobby (con pin)
    if (status === 'esperando' && pin) {
      return <LobbyScreen />;
    }

    // 3. Responder pregunta
    if (status === 'pregunta') {
      return (
        <QuestionScreen
          onSelectOption={(optionId) => emitSubmitAnswer(optionId)}
          options={(currentQuestion as unknown as { options?: Array<{ id: string; label?: string }> })?.options}
        />
      );
    }

    // 4. Respuesta registrada
    if (status === 'respondí') {
      return (
        <SubmittedScreen 
          selectedOption={selectedOptionId || undefined}
          options={(currentQuestion as unknown as { options?: Array<{ id: string; label?: string }> })?.options} 
        />
      );
    }

    // 5. Resultado de la ronda
    if (status === 'resultado' && lastRoundResult) {
      return (
        <RoundResultScreen
          isCorrect={lastRoundResult.isCorrect}
          scoreGained={lastRoundResult.scoreGained}
          totalScore={lastRoundResult.totalScore}
          rank={lastRoundResult.rank}
        />
      );
    }

    // 6. Resumen final
    if (status === 'final' && finalResult) {
      return (
        <GameOverScreen
          finalRank={finalResult.finalRank}
          totalScore={finalResult.totalScore}
          onReset={() => useParticipantStore.getState().dispatch({ type: 'RESET_GAME' })}
        />
      );
    }

    return null;
  };

  return (
    <ThemeProvider>
      <div className={styles.root}>
        <BackgroundShapes>
          {isReconnecting && status !== 'abandonó' && status !== 'expulsado' && (<ReconnectingOverlay />)}
          {renderCurrentView()}
        </BackgroundShapes>
      </div>
    </ThemeProvider>
  );
};