import { Link } from "react-router-dom";
import { Button } from "../../ui/Button";
import { FormMessage } from "../../ui/FormMessage";
import { TextField } from "../../ui/TextField";
import styles from "./AuthView.module.css";
import { useResetPasswordRequestViewModel } from "./useResetPasswordRequestViewModel";

// HU-1.4: primer paso, pedir el enlace al correo de la cuenta.
export function ResetPasswordRequestView() {
  const vm = useResetPasswordRequestViewModel();

  return (
    <section className={styles.card} aria-labelledby="recuperar-titulo">
      <h1 id="recuperar-titulo" className={styles.title}>
        Recuperar contraseña
      </h1>
      {vm.notice && <FormMessage tone="info">{vm.notice}</FormMessage>}

      {vm.sent ? (
        <>
          <FormMessage tone="info">
            Si ese correo tiene una cuenta, te enviamos un enlace para elegir una contraseña nueva. Vence en 30
            minutos y sirve una sola vez.
          </FormMessage>
          <p className={styles.switch}>
            <Link to="/login">Volver al inicio de sesión</Link>
          </p>
        </>
      ) : (
        <>
          <form className={styles.form} onSubmit={vm.submit} noValidate>
            {vm.formError && <FormMessage>{vm.formError}</FormMessage>}
            <TextField
              label="Correo"
              type="email"
              name="email"
              autoComplete="email"
              value={vm.values.email}
              onChange={(event) => vm.setField("email", event.target.value)}
              error={vm.errors.email}
              hint="Te enviamos un enlace para elegir una contraseña nueva."
            />
            <Button type="submit" className={styles.submit} disabled={!vm.canSubmit}>
              {vm.sending ? "Enviando…" : "Enviar enlace"}
            </Button>
          </form>

          <p className={styles.switch}>
            ¿Ya la recordaste? <Link to="/login">Inicia sesión</Link>
          </p>
        </>
      )}
    </section>
  );
}
