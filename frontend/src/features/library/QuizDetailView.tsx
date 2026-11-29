import { useRef } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { Button } from "../../ui/Button";
import { ConfirmDialog } from "../../ui/ConfirmDialog";
import answerStyles from "../../ui/Answer.module.css";
import { SHAPES } from "../../ui/answers";
import { FormMessage } from "../../ui/FormMessage";
import { LinkButton } from "../../ui/LinkButton";
import styles from "./Library.module.css";
import { QuestionFormDialog } from "./QuestionFormDialog";
import { QuestionImageDialog } from "./QuestionImageDialog";
import { QuestionOrderList } from "./QuestionOrderList";
import { QuestionThumbnail } from "./QuestionThumbnail";
import { QuizFormDialog } from "./QuizFormDialog";
import { StartGameDialog } from "./StartGameDialog";
import { useCoverViewModel } from "./useCoverViewModel";
import { useQuizDetailViewModel } from "./useQuizDetailViewModel";

// key: al pasar de un cuestionario a otro por la misma ruta (por ejemplo al duplicar, HU-2.7)
// la pantalla empieza de cero y no arrastra diálogos ni avisos del anterior
export function QuizDetailView() {
  const { quizId = "" } = useParams();
  return <QuizDetail key={quizId} quizId={quizId} />;
}

function QuizDetail({ quizId }: { quizId: string }) {
  const vm = useQuizDetailViewModel(quizId);
  const cover = useCoverViewModel(quizId, vm.quiz?.coverUrl);
  const coverInputRef = useRef<HTMLInputElement>(null);

  if (vm.status === "noDisponible") return <Navigate to={vm.libraryPath} replace state={vm.notAvailableState} />;

  return (
    <section className={styles.page} aria-labelledby="detalle-titulo">
      <Link to={vm.libraryPath} className={styles.back}>
        ← Mis cuestionarios
      </Link>

      {vm.notice && (
        <div className={styles.notice}>
          <FormMessage tone="info">{vm.notice}</FormMessage>
          <Button variant="secondary" onClick={vm.dismissNotice} aria-label="Cerrar aviso">
            ×
          </Button>
        </div>
      )}

      {vm.duplicateError && (
        <div className={styles.notice}>
          <FormMessage>{vm.duplicateError}</FormMessage>
          <Button variant="secondary" onClick={vm.dismissDuplicateError} aria-label="Cerrar aviso">
            ×
          </Button>
        </div>
      )}

      {vm.status === "cargando" && <div className={`${styles.card} ${styles.skeleton}`} aria-busy="true" />}

      {vm.status === "error" && (
        <div className={styles.state}>
          <FormMessage>{vm.loadError}</FormMessage>
          <Button variant="secondary" onClick={vm.retry}>
            Reintentar
          </Button>
        </div>
      )}

      {vm.details && (
        <>
          <header className={styles.pageHeader}>
            <div className={styles.detailIntro}>
              <div className={styles.coverBlock}>
                {cover.src && !cover.imageFailed ? (
                  <img
                    src={cover.src}
                    alt={`Portada de ${vm.details.title}`}
                    className={styles.coverImage}
                    onError={cover.markImageFailed}
                  />
                ) : (
                  <div className={styles.coverPlaceholder} aria-hidden="true">
                    {cover.hasCover ? "Portada no disponible" : "Sin portada"}
                  </div>
                )}
                <input
                  ref={coverInputRef}
                  type="file"
                  accept={cover.accept}
                  className={styles.coverInput}
                  aria-label="Elegir imagen de portada"
                  onChange={(event) => cover.onFilePicked(event.target.files)}
                />
                <div className={styles.coverActions}>
                  <Button
                    variant="secondary"
                    onClick={() => cover.openPicker(coverInputRef.current)}
                    disabled={cover.busy}
                  >
                    {cover.uploading ? "Subiendo…" : cover.hasCover ? "Cambiar portada" : "Subir portada"}
                  </Button>
                  <Button variant="secondary" onClick={cover.askClear} disabled={cover.busy}>
                    Quitar portada
                  </Button>
                </div>
                {cover.error && <FormMessage>{cover.error}</FormMessage>}
                {cover.info && (
                  <div className={styles.notice}>
                    <FormMessage tone="info">{cover.info}</FormMessage>
                    <Button variant="secondary" onClick={cover.dismissInfo} aria-label="Cerrar aviso">
                      ×
                    </Button>
                  </div>
                )}
                {cover.imageFailed && <FormMessage tone="info">No se pudo mostrar la portada.</FormMessage>}
              </div>
              <div>
                <h1 id="detalle-titulo">{vm.details.title}</h1>
                {vm.details.description && <p className={styles.detailDescription}>{vm.details.description}</p>}
                <p className={styles.muted}>{vm.details.summary}</p>
              </div>
            </div>
            <div className={styles.cardActions}>
              <Button onClick={vm.startQuiz} disabled={vm.startPending}>
                {vm.startGameLabel}
              </Button>
              {vm.canPreview ? (
                <LinkButton to={vm.previewPath} variant="secondary">
                  Vista previa
                </LinkButton>
              ) : (
                <Button variant="secondary" disabled title={vm.previewHint}>
                  Vista previa
                </Button>
              )}
              <Button variant="secondary" onClick={vm.duplicate} disabled={vm.duplicating}>
                {vm.duplicating ? "Duplicando…" : "Duplicar"}
              </Button>
              <Button variant="secondary" onClick={vm.openEdit}>
                Editar datos
              </Button>
              <Button variant="secondary" onClick={vm.askDelete}>
                Eliminar
              </Button>
            </div>
          </header>

          <section aria-labelledby="preguntas-titulo" className={styles.questions}>
            <div className={styles.sectionHeader}>
              <h2 id="preguntas-titulo">Preguntas</h2>
              {!vm.order.ordering && (
                <div className={styles.cardActions}>
                  {vm.order.available && (
                    <Button variant="secondary" onClick={vm.startOrdering}>
                      Ordenar preguntas
                    </Button>
                  )}
                  <Button onClick={vm.openNewQuestion}>Agregar pregunta</Button>
                </div>
              )}
            </div>

            {vm.questionNotice && (
              <div className={styles.notice}>
                <FormMessage tone="info">{vm.questionNotice}</FormMessage>
                <Button variant="secondary" onClick={vm.dismissQuestionNotice} aria-label="Cerrar aviso">
                  ×
                </Button>
              </div>
            )}

            {vm.order.ordering ? (
              <QuestionOrderList order={vm.order} />
            ) : vm.details.questions.length === 0 ? (
              <p className={styles.muted}>Este cuestionario todavía no tiene preguntas.</p>
            ) : (
              <ol className={styles.questionList}>
                {vm.details.questions.map((question) => (
                  <li key={question.id} className={styles.card}>
                    <div className={styles.questionHeader}>
                      <p className={styles.questionText}>
                        <span className={styles.questionNumber}>{question.number}.</span> {question.text}
                      </p>
                      <div className={styles.cardActions}>
                        <Button
                          variant="secondary"
                          onClick={() => vm.openImageDialog(question.id)}
                          aria-label={`Imagen de la pregunta ${question.number}`}
                        >
                          Imagen
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() => vm.openEditQuestion(question.id)}
                          aria-label={`Editar la pregunta ${question.number}`}
                        >
                          Editar
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() => vm.askDeleteQuestion(question.id)}
                          aria-label={`Eliminar la pregunta ${question.number}`}
                        >
                          Eliminar
                        </Button>
                      </div>
                    </div>
                    {question.imageSrc && (
                      <QuestionThumbnail
                        src={question.imageSrc}
                        alt={`Imagen de la pregunta ${question.number}`}
                      />
                    )}
                    <p className={styles.muted}>{question.meta}</p>
                    <ul className={styles.options}>
                      {question.options.map((option) => (
                        <li key={option.id} className={`${styles.option} ${answerStyles[`answer${option.answer}`]}`}>
                          <span aria-hidden="true">{SHAPES[option.answer]}</span>
                          <span className={styles.optionText}>{option.text}</span>
                          {option.isCorrect && (
                            <span className={styles.correct}>
                              <span aria-hidden="true">✓</span> Correcta
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}

      <QuizFormDialog open={vm.editing} quiz={vm.quiz} onSaved={vm.closeEdit} onCancel={vm.closeEdit} />

      <StartGameDialog startGame={vm.startGame} />

      <QuestionFormDialog
        open={vm.questionEditorOpen}
        quizId={quizId}
        question={vm.editingQuestion}
        onSaved={vm.saveQuestion}
        onCancel={vm.cancelQuestionEditor}
      />

      {vm.imageQuestion && (
        <QuestionImageDialog
          open
          quizId={quizId}
          question={vm.imageQuestion}
          onClose={vm.closeImageDialog}
          onQuestionMissing={vm.questionMissing}
        />
      )}

      <ConfirmDialog
        open={vm.confirmingDelete}
        title="Eliminar cuestionario"
        confirmLabel="Eliminar"
        pendingLabel="Eliminando…"
        pending={vm.deleting}
        error={vm.deleteError}
        onConfirm={vm.confirmDelete}
        onCancel={vm.cancelDelete}
      >
        <p>
          ¿Eliminar <strong>«{vm.details?.title}»</strong>? Se borran también sus preguntas. Esta acción no se
          puede deshacer.
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        open={cover.confirmingClear}
        title="Quitar portada"
        confirmLabel="Quitar"
        pendingLabel="Quitando…"
        pending={cover.clearing}
        error={cover.error}
        onConfirm={cover.confirmClear}
        onCancel={cover.cancelClear}
      >
        <p>¿Quitar la portada de este cuestionario? Las preguntas no cambian.</p>
      </ConfirmDialog>

      <ConfirmDialog
        open={vm.confirmingDeleteQuestion}
        title="Eliminar pregunta"
        confirmLabel="Eliminar"
        pendingLabel="Eliminando…"
        pending={vm.deletingQuestion}
        error={vm.deleteQuestionError}
        onConfirm={vm.confirmDeleteQuestion}
        onCancel={vm.cancelDeleteQuestion}
      >
        <p>
          ¿Eliminar la pregunta <strong>«{vm.questionToDelete}»</strong>? Esta acción no se puede deshacer.
        </p>
      </ConfirmDialog>
    </section>
  );
}
