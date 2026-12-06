import styles from "./History.module.css";

type PlayerRow = {
  nickname: string;
  rank: number;
  score: string;
  correct: string;
  avgTime: string;
};

// HU-9.2: tabla final tal como quedó guardada, sin recalcular puestos ni puntajes.
export function GamePlayersTable({ players, playersLabel }: { players: PlayerRow[]; playersLabel: string }) {
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <caption className={styles.tableCaption}>Ranking final · {playersLabel}</caption>
        <thead>
          <tr>
            <th scope="col">Puesto</th>
            <th scope="col">Apodo</th>
            <th scope="col">Puntaje</th>
            <th scope="col">Aciertos</th>
            <th scope="col">Tiempo promedio</th>
          </tr>
        </thead>
        <tbody>
          {players.map((player) => (
            <tr key={`${player.rank}-${player.nickname}`}>
              <td>{player.rank}.º</td>
              <th scope="row">{player.nickname}</th>
              <td>{player.score}</td>
              <td>{player.correct}</td>
              <td>{player.avgTime}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
