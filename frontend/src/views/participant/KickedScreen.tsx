import React from 'react'; 
import { useParticipantStore } from '../../model/participant/useParticipantStore'; 
import styles from './KickedScreen.module.css'; 

export const KickedScreen: React.FC = () => { 
    const kickReason = useParticipantStore((state) => state.kickReason); 
    const dispatch = useParticipantStore((state) => state.dispatch); 
    
    return ( 
        <div className={styles.container}> 
            <div className={styles.card}>
                <div className={styles.icon}>🚫</div>
                <h2 className={styles.title}>Has sido expulsado de la sala</h2> 
                {kickReason && <p className={styles.reason}>Razón: {kickReason}</p>} 
                <button 
                    className={styles.button} 
                    onClick={() => dispatch({ type: 'RESET_GAME' })} 
                > 
                    Volver al Inicio 
                </button> 
            </div>
        </div>
    );
};