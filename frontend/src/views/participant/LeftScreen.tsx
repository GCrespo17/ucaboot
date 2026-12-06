import React from 'react'; 
import { useParticipantStore } from '../../model/participant/useParticipantStore'; 
import styles from './KickedScreen.module.css'; 

export const LeftScreen: React.FC = () => { 
    const dispatch = useParticipantStore((state) => state.dispatch);

    return ( 
        <div className={styles.container}> 
            <div className={styles.card}> 
                <div className={styles.icon}>👋</div> 
                <h2 className={styles.title}>Has salido de la partida</h2> 
                <p className={styles.reason}>Esperamos verte de nuevo en una próxima ronda de Ucaboot.</p> 
                <button className={styles.button} onClick={() => dispatch({ type: 'RESET_GAME' })}>
                Unirse a otra sala
                </button>
            </div> 
        </div> 
    );
};