import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiErrorMessage, isApiError } from "../../model/api/http";
import { mediaUrl } from "../../model/api/mediaUrl";
import { checkCoverFile, COVER_ACCEPT } from "../../model/quizzes/coverFile";
import { useClearQuizCover, useSetQuizCover } from "../../model/quizzes/quizQueries";
import type { LibraryNotice } from "./useLibraryViewModel";

const LIBRARY = "/anfitrion/cuestionarios";
const NOT_AVAILABLE: LibraryNotice = { notice: "Ese cuestionario no está disponible." };

// HU-2.6: subir, reemplazar o quitar la portada del cuestionario
export function useCoverViewModel(quizId: string, coverUrl: string | null | undefined) {
  const navigate = useNavigate();
  const setCover = useSetQuizCover(quizId);
  const clearCover = useClearQuizCover(quizId);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const src = mediaUrl(coverUrl ?? null);
  const hasCover = Boolean(coverUrl);
  const imageFailed = Boolean(src && failedSrc === src);
  const busy = setCover.isPending || clearCover.isPending;

  // HU-2.6 paso 2: el botón abre el selector nativo
  function openPicker(input: HTMLInputElement | null) {
    if (busy || !input) return;
    setError(null);
    setInfo(null);
    // Permite elegir otra vez el mismo archivo después de un rechazo (FA1)
    input.value = "";
    input.click();
  }

  function onFilePicked(fileList: FileList | null) {
    const file = fileList?.[0];
    if (!file) return; // FA4: canceló el selector

    const check = checkCoverFile(file);
    if (!check.ok) {
      // FA1: no se llama al API y la portada anterior sigue
      setError(check.message);
      return;
    }

    setError(null);
    setInfo(null);
    setCover.mutate(
      { file: check.file, contentType: check.contentType },
      {
        onSuccess: () => setFailedSrc(null),
        onError: (err) => {
          if (isApiError(err, "QUIZ_NOT_FOUND")) navigate(LIBRARY, { replace: true, state: NOT_AVAILABLE });
          else setError(apiErrorMessage(err)); // FA3, FA5
        },
      },
    );
  }

  function askClear() {
    setError(null);
    setInfo(null);
    if (!hasCover) {
      // FA2: ya estaba sin portada
      setInfo("Este cuestionario ya está sin portada.");
      return;
    }
    setConfirmingClear(true);
  }

  function confirmClear() {
    setError(null);
    clearCover.mutate(undefined, {
      onSuccess: () => {
        setConfirmingClear(false);
        setFailedSrc(null);
      },
      onError: (err) => {
        if (isApiError(err, "QUIZ_NOT_FOUND")) navigate(LIBRARY, { replace: true, state: NOT_AVAILABLE });
        else setError(apiErrorMessage(err));
      },
    });
  }

  return {
    accept: COVER_ACCEPT,
    src,
    hasCover,
    imageFailed,
    busy,
    uploading: setCover.isPending,
    clearing: clearCover.isPending,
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
