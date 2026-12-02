import { Link } from "react-router-dom";
import { Button } from "../../ui/Button";
import { FormMessage } from "../../ui/FormMessage";
import { TextField } from "../../ui/TextField";
import styles from "./AuthView.module.css";
import { useResetPasswordViewModel } from "./useResetPasswordViewModel";

// HU-1.4: segundo paso, contraseña nueva desde el enlace del correo.
export function ResetPasswordView() {
  const vm = useResetPasswordViewModel();

  if (vm.status === "verificando") {
    return (
      <section className={styles.card} aria-labelledby="nueva-titulo" aria-busy="true">
        <h1 id="nueva-titulo" className={styles.title}>
          Contraseña nueva
        </h1>
        <FormMessage tone="info">Comprobando el enlace…</FormMessage>
      </section>
    );
  }

  if (vm.status === "enlaceInvalido") {
    return (
      <section className={styles.card} aria-labelledby="nueva-titulo">
        <h1 id="nueva-titulo" className={styles.title}>
          Contraseña nueva
        </h1>
        {/* FA3 y FA4: el enlace venció o ya se usó; no se toca la cuenta */}
        <FormMessage>El enlace ya se usó o venció. Pide uno nuevo para elegir la contraseña.</FormMessage>
        <p className={styles.switch}>
          <Link to="/recuperar">Pedir otro enlace</Link> · <Link to="/login">Volver al inicio de sesión</Link>
        </p>
      </section>
    );
  }

  return (
    <section className={styles.card} aria-labelledby="nueva-titulo">
      <h1 id="nueva-titulo" className={styles.title}>
        Contraseña nueva
      </h1>
      <p className={styles.switch}>
        Escribe la contraseña con la que vas a entrar a partir de ahora.
      </p>

      <form className={styles.form} onSubmit={vm.submit} noValidate>
        {vm.formError && <FormMessage>{vm.formError}</FormMessage>}
        <TextField
          label="Contraseña nueva"
          type="password"
          name="password"
          autoComplete="new-password"
          value={vm.values.password}
          onChange={(event) => vm.setField("password", event.target.value)}
          error={vm.errors.password}
        />
        <TextField
          label="Repite la contraseña"
          type="password"
          name="confirm"
          autoComplete="new-password"
          value={vm.values.confirm}
          onChange={(event) => vm.setField("confirm", event.target.value)}
          error={vm.errors.confirm}
        />
        <Button type="submit" className={styles.submit} disabled={!vm.canSubmit}>
          {vm.saving ? "Guardando…" : "Guardar contraseña"}
        </Button>
      </form>

      <p className={styles.switch}>
        Al guardar se cierran las sesiones abiertas de esta cuenta, también esta.
      </p>
    </section>
  );
}
