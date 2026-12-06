import { Link } from "react-router-dom";
import { Button } from "../../ui/Button";
import { FormMessage } from "../../ui/FormMessage";
import { LinkButton } from "../../ui/LinkButton";
import styles from "./History.module.css";
import { useHistoryViewModel } from "./useHistoryViewModel";

// HU-9.1: partidas terminadas del anfitrión
export function HistoryView() {
  const vm = useHistoryViewModel();

  return (
    <section className={styles.page} aria-labelledby="historial-titulo">
      <header className={styles.pageHeader}>
        <div>
          <h1 id="historial-titulo">Historial</h1>
          <p className={styles.muted}>Partidas terminadas de tu cuenta, de la más reciente a la más antigua.</p>
        </div>
        <LinkButton to="/anfitrion/cuestionarios" variant="secondary">
          Mis cuestionarios
        </LinkButton>
      </header>

      {vm.notice && (
        <div className={styles.notice}>
          <FormMessage tone="info">{vm.notice}</FormMessage>
          <Button variant="secondary" onClick={vm.dismissNotice} aria-label="Cerrar aviso">
            ×
          </Button>
        </div>
      )}

      {vm.status === "cargando" && (
        <ul className={styles.grid} aria-busy="true" aria-label="Cargando historial">
          {[0, 1, 2].map((key) => (
            <li key={key} className={`${styles.gameCard} ${styles.skeleton}`} />
          ))}
        </ul>
      )}

      {vm.status === "error" && (
        <div className={styles.state}>
          <FormMessage>{vm.loadError}</FormMessage>
          <Button variant="secondary" onClick={vm.retry}>
            Reintentar
          </Button>
        </div>
      )}

      {vm.status === "vacia" && (
        <div className={styles.state}>
          <p className={styles.stateTitle}>Todavía no tienes partidas terminadas.</p>
          <p className={styles.muted}>Cuando termines una partida, aparecerá aquí con sus resultados.</p>
          <LinkButton to="/anfitrion/cuestionarios">Ir a mis cuestionarios</LinkButton>
        </div>
      )}

      {vm.status === "lista" && (
        <ol className={styles.grid}>
          {vm.items.map((game) => (
            <li key={game.id} className={styles.gameCard}>
              <p className={styles.reason}>{game.reason}</p>
              <h2 className={styles.gameTitle}>
                <Link to={game.href}>{game.title}</Link>
              </h2>
              <p className={styles.muted}>
                <time dateTime={game.finishedAt}>Cerrada el {game.finished}</time>
              </p>
              <p className={styles.muted}>
                {game.players} · {game.questions}
              </p>
              <div className={styles.cardActions}>
                <LinkButton to={game.href} variant="secondary">
                  Ver detalle
                </LinkButton>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
