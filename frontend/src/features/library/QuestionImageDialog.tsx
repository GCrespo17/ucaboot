import { useRef } from "react";
import type { Question } from "../../model/types/quiz";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { DialogActions } from "../../ui/DialogActions";
import { FormMessage } from "../../ui/FormMessage";
import styles from "./Library.module.css";
import { useQuestionImageDialogViewModel } from "./useQuestionImageDialogViewModel";

type QuestionImageDialogProps = {
  open: boolean;
  quizId: string;
  question: Question;
  onClose: () => void;
  onQuestionMissing: () => void;
};

// HU-3.5: imagen de una pregunta ya guardada. Se administra aparte del formulario
// para que editar texto y opciones no toque el archivo.
export function QuestionImageDialog({
  open,
  quizId,
  question,
  onClose,
  onQuestionMissing,
}: QuestionImageDialogProps) {
  const vm = useQuestionImageDialogViewModel({ quizId, question, onQuestionMissing });
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <Dialog
      open={open}
      title={`Imagen de la pregunta ${question.position + 1}`}
      onClose={vm.busy ? () => {} : onClose}
    >
      <div className={styles.imageDialog}>
        <div className={styles.imagePreview}>
          {vm.src && !vm.imageFailed ? (
            <img src={vm.src} alt={`Imagen de la pregunta ${question.position + 1}`} onError={vm.markImageFailed} />
          ) : (
            <span>{vm.hasImage ? "Imagen no disponible" : "Sin imagen"}</span>
          )}
        </div>

        <input
          ref={inputRef}
          type="file"
          accept={vm.accept}
          className={styles.coverInput}
          aria-label="Elegir imagen de la pregunta"
          onChange={(event) => vm.onFilePicked(event.target.files)}
        />

        {vm.imageFailed && <FormMessage tone="info">No se pudo mostrar la imagen.</FormMessage>}
        {vm.error && <FormMessage>{vm.error}</FormMessage>}
        {vm.info && <FormMessage tone="info">{vm.info}</FormMessage>}

        {vm.confirmingClear ? (
          <div className={styles.confirmClear}>
            <p>¿Quitar la imagen de esta pregunta? El texto y las opciones no cambian.</p>
            <DialogActions>
              <Button variant="secondary" onClick={vm.cancelClear} disabled={vm.clearing}>
                Cancelar
              </Button>
              <Button variant="danger" onClick={vm.confirmClear} disabled={vm.clearing}>
                {vm.clearing ? "Quitando…" : "Quitar"}
              </Button>
            </DialogActions>
          </div>
        ) : (
          <>
            <div className={styles.imageActions}>
              <Button
                variant="secondary"
                onClick={() => vm.openPicker(inputRef.current)}
                disabled={vm.busy}
              >
                {vm.uploading ? "Subiendo…" : vm.hasImage ? "Cambiar imagen" : "Subir imagen"}
              </Button>
              <Button variant="secondary" onClick={vm.askClear} disabled={vm.busy}>
                Quitar imagen
              </Button>
            </div>
            <DialogActions>
              <Button variant="secondary" onClick={onClose} disabled={vm.busy}>
                Cerrar
              </Button>
            </DialogActions>
          </>
        )}
      </div>
    </Dialog>
  );
}
