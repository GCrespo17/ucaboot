import { useState } from "react";
import styles from "./Library.module.css";

// Miniatura de HU-3.5 en el detalle: si el archivo no carga, la pregunta sigue siendo válida.
export function QuestionThumbnail({ src, alt }: { src: string; alt: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (failedSrc === src) return <span className={styles.questionImageFailed}>No se pudo mostrar la imagen.</span>;
  return <img src={src} alt={alt} className={styles.questionImage} onError={() => setFailedSrc(src)} />;
}
