import { Link, Navigate, useParams } from "react-router-dom";
import { Button } from "../../ui/Button";
import { FormMessage } from "../../ui/FormMessage";
import { LinkButton } from "../../ui/LinkButton";
import { GamePlayersTable } from "./GamePlayersTable";
import { GameQuestionResult } from "./GameQuestionResult";
import styles from "./History.module.css";
import { historyPath } from "./useHistoryViewModel";
import { useGameDetailViewModel } from "./useGameDetailViewModel";

// HU-9.2: detalle guardado de una partida. HU-9.3: exportación del CSV.
export function GameDetailView() {
  const { gameId = "" } = useParams();
  const vm = useGameDetailViewModel(gameId);

  if (vm.status === "noDisponible") {
    return <Navigate to={historyPath} replace state={vm.notAvailableState} />;
  }

  return (
    <section className={styles.page} aria-labelledby="partida-titulo">
      <Link to={historyPath} className={styles.back}>
        ← Historial
      </Link>

      {vm.status === "cargando" && <div className={`${styles.detailCard} ${styles.skeleton}`} aria-busy="true" />}

      {vm.status === "error" && (
        <div className={styles.state}>
          <FormMessage>{vm.loadError}</FormMessage>
          <Button variant="secondary" onClick={vm.retry}>
            Reintentar
          </Button>
        </div>
      )}

      {vm.detail && (
        <>
          <header className={styles.pageHeader}>
            <div>
              <p className={styles.reason}>{vm.detail.reason}</p>
              <h1 id="partida-titulo">{vm.detail.title}</h1>
              <p className={styles.muted}>
                <time dateTime={vm.detail.finishedAt}>Cerrada el {vm.detail.finished}</time> ·{" "}
                {vm.detail.playersLabel} · {vm.detail.questionsLabel}
              </p>
            </div>
            <div className={styles.actions}>
              <Button onClick={vm.exportCsv} disabled={vm.exporting}>
                {vm.exportLabel}
              </Button>
              <LinkButton to={historyPath} variant="secondary">
                Volver al historial
              </LinkButton>
            </div>
          </header>

          {vm.exportError && <FormMessage>{vm.exportError}</FormMessage>}

          <dl className={styles.stats}>
            <div className={styles.stat}>
              <dt>Participantes</dt>
              <dd>{vm.detail.playersLabel}</dd>
            </div>
            <div className={styles.stat}>
              <dt>Preguntas proyectadas</dt>
              <dd>{vm.detail.questionsLabel}</dd>
            </div>
            <div className={styles.stat}>
              <dt>Acierto global</dt>
              <dd>{vm.detail.accuracy}</dd>
            </div>
          </dl>

          <section aria-labelledby="ranking-titulo" className={styles.section}>
            <h2 id="ranking-titulo">Ranking final</h2>
            <GamePlayersTable players={vm.detail.players} playersLabel={vm.detail.playersLabel} />
          </section>

          <section aria-labelledby="preguntas-partida-titulo" className={styles.section}>
            <h2 id="preguntas-partida-titulo">Preguntas</h2>
            <ol className={styles.questionList}>
              {vm.detail.questions.map((question) => (
                <GameQuestionResult key={question.number} question={question} />
              ))}
            </ol>
          </section>
        </>
      )}
    </section>
  );
}
