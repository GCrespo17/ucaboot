import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiErrorMessage, isApiError } from "../../model/api/http";
import { mediaUrl } from "../../model/api/mediaUrl";
import { checkImageFile, IMAGE_ACCEPT } from "../../model/quizzes/imageFile";
import { useClearQuestionImage, useSetQuestionImage } from "../../model/quizzes/quizQueries";
import type { Question } from "../../model/types/quiz";
import type { LibraryNotice } from "./useLibraryViewModel";

const LIBRARY = "/anfitrion/cuestionarios";
const NOT_AVAILABLE: LibraryNotice = { notice: "Ese cuestionario no está disponible." };

type Options = {
  quizId: string;
  question: Question;
  // El detalle se refresca y cierra el diálogo: la pregunta ya no existe
  onQuestionMissing: () => void;
};

// HU-3.5: subir, reemplazar o quitar la imagen de una pregunta guardada.
export function useQuestionImageDialogViewModel({ quizId, question, onQuestionMissing }: Options) {
  const navigate = useNavigate();
  const setImage = useSetQuestionImage(quizId);
  const clearImage = useClearQuestionImage(quizId);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const src = mediaUrl(question.imageUrl);
  const hasImage = Boolean(question.imageUrl);
  const imageFailed = Boolean(src && failedSrc === src);
  const busy = setImage.isPending || clearImage.isPending;

  function openPicker(input: HTMLInputElement | null) {
    if (busy || !input) return;
    setError(null);
    setInfo(null);
    // Permite volver a elegir el mismo archivo tras un rechazo
    input.value = "";
    input.click();
  }

  function onFilePicked(fileList: FileList | null) {
    const file = fileList?.[0];
    if (!file) return; // FA5: conserva la imagen anterior

    const check = checkImageFile(file);
    if (!check.ok) {
      // FA1: no se llama al API y la imagen anterior sigue
      setError(check.message);
      return;
    }

    setError(null);
    setInfo(null);
    setImage.mutate(
      { questionId: question.id, file: check.file, contentType: check.contentType },
      {
        onSuccess: () => {
          setFailedSrc(null);
          setInfo("Imagen actualizada.");
        },
        onError: handleError,
      },
    );
  }

  function askClear() {
    setError(null);
    setInfo(null);
    if (!hasImage) {
      // FA2: ya estaba sin imagen
      setInfo("Esta pregunta ya está sin imagen.");
      return;
    }
    setConfirmingClear(true);
  }

  function confirmClear() {
    setError(null);
    clearImage.mutate(question.id, {
      onSuccess: () => {
        setConfirmingClear(false);
        setFailedSrc(null);
        setInfo("Se quitó la imagen.");
      },
      onError: handleError,
    });
  }

  function handleError(err: unknown) {
    if (isApiError(err, "QUIZ_NOT_FOUND")) {
      navigate(LIBRARY, { replace: true, state: NOT_AVAILABLE });
      return;
    }
    if (isApiError(err, "QUESTION_NOT_FOUND")) {
      onQuestionMissing();
      return;
    }
    setError(apiErrorMessage(err)); // FA1, FA3 y FA6 conservan la imagen anterior
  }

  return {
    accept: IMAGE_ACCEPT,
    src,
    hasImage,
    imageFailed,
    busy,
    uploading: setImage.isPending,
    clearing: clearImage.isPending,
    error,
    info,
    dismissInfo: () => setInfo(null),
    openPicker,
    onFilePicked,
    markImageFailed: () => {
      if (src) setFailedSrc(src);
    },
    confirmingClear,
    askClear,
    cancelClear: () => setConfirmingClear(false),
    confirmClear,
  };
}
