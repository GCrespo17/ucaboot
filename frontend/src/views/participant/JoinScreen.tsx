import React, { useState } from 'react'; 
import { emitJoinRoom } from '../../model/realtime/socket';
import { pinFromSearch } from '../../model/rooms/joinUrl';
import  UcabootLogo  from "../../assets/Ucaboot.svg"; 
import styles from './JoinScreen.module.css';

export const JoinScreen: React.FC = () => { 
    // El QR del lobby abre /jugar?pin=…: el PIN llega escrito y falta el apodo (HU-4.3)
    const [pin, setPin] = useState(() => pinFromSearch(window.location.search));
    const [nickname, setNickname] = useState(''); 
    const [error, setError] = useState<string | null>(null);
    const [joining, setJoining] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (joining) return;
    const cleanPin = pin.trim();
    const cleanNickname = nickname.trim();

    // Validación 1: El PIN debe tener exactamente 6 dígitos numéricos
    if (!/^\d{6}$/.test(cleanPin)) {
      setError('El PIN debe ser un número de 6 dígitos.');
      return;
    }

    // Validación 2: El apodo debe tener al menos 2 caracteres
    if (cleanNickname.length < 2) {
      setError('El apodo debe tener al menos 2 caracteres.');
      return;
    }

    setError(null);
    setJoining(true);
    const result = await emitJoinRoom(cleanPin, cleanNickname);
    setJoining(false);
    if (!result.ok) {
      setError(result.message);
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <img src={UcabootLogo} alt="Ucaboot" className={styles.logo} />
        <p className={styles.subtitle}>Unirse a la partida</p>

        {error && <div className={styles.errorBox}>{error}</div>}

        <form onSubmit={handleSubmit} className={styles.form}>
          <div className={styles.inputGroup}>
            <label className={styles.label}>PIN de la Sala</label>
            <input
              type="text"
              maxLength={6}
              placeholder="Ej: 123456"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              className={styles.input}
            />
          </div>

          <div className={styles.inputGroup}>
            <label className={styles.label}>Tu Apodo</label>
            <input
              type="text"
              maxLength={20}
              placeholder="Ej: Pablo"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              className={styles.input}
            />
          </div>

          <button type="submit" className={styles.button} disabled={joining}>
            {joining ? 'Ingresando...' : '¡Ingresar!'}
          </button>
        </form>
      </div>
    </div>
  );
};