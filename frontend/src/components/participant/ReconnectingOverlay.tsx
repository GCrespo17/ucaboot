import React from 'react'; 
import styles from './ReconnectingOverlay.module.css'; 

export const ReconnectingOverlay: React.FC = () => { 
    return ( 
        <div className={styles.overlay}> 
            <div className={styles.card}> 
                <div className={styles.spinner}></div> 
                <div className={styles.title}>Reconectando a la partida...</div> 
                <div className={styles.text}>Detectamos una inestabilidad en tu conexión a la red.</div> 
            </div> 
        </div> 
    ); 
};