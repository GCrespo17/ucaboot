import { Button } from "../ui/Button";
import styles from "./StatusPage.module.css";

interface ErrorFallbackProps {
  onReset: () => void;
}

export function ErrorFallback({ onReset }: ErrorFallbackProps) {
  return (
    <section className={styles.page}>
      <h1>Algo salió mal</h1>
      <p>Ocurrió un error inesperado. Puedes intentar recargar la pantalla.</p>
      <Button onClick={onReset}>Recargar</Button>
      <Button variant="secondary" onClick={() => window.location.assign("/")}>
        Volver al inicio
      </Button>
    </section>
  );
}
