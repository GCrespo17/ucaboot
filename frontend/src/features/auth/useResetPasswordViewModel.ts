import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { AUTH_ERROR_MESSAGES } from "../../model/auth/authErrors";
import { completePasswordReset, hasRecoverySession } from "../../model/auth/authService";
import { recoveryPasswordSchema } from "../../model/auth/password";
import { isAuthConfigured } from "../../model/auth/supabase";
import { fieldErrors, type FieldErrors } from "../../model/forms";

type Field = "password" | "confirm";

type Status = "verificando" | "listo" | "enlaceInvalido";

// Aviso que ve el inicio de sesión después de guardar la contraseña (paso 8)
export const PASSWORD_RESET_DONE = "Contraseña actualizada. Entra con la nueva.";

// HU-1.4: segundo paso, el enlace del correo abre una sesión de un solo uso. Mientras esa
// sesión exista, el enlace es válido; si no, venció o ya se usó (FA3 y FA4).
export function useResetPasswordViewModel() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<Status>(isAuthConfigured ? "verificando" : "enlaceInvalido");
  const [values, setValues] = useState<Record<Field, string>>({ password: "", confirm: "" });
  const [errors, setErrors] = useState<FieldErrors<Field>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isAuthConfigured) return;
    let active = true;
    // getSession espera a que Supabase procese el enlace de la URL, así no hay carrera
    void hasRecoverySession().then((hasSession) => {
      if (active) setStatus(hasSession ? "listo" : "enlaceInvalido");
    });
    return () => {
      active = false;
    };
  }, []);

  function setField(field: Field, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || status !== "listo") return;

    // FA5: la política y la confirmación se validan antes de tocar la cuenta
    const parsed = recoveryPasswordSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }

    setErrors({});
    setFormError(null);
    setSaving(true);
    const result = await completePasswordReset(parsed.data.password);
    setSaving(false);

    if (!result.ok) {
      // El enlace se consumió mientras tanto: se ofrece pedir otro
      if (result.error === "enlaceInvalido") {
        setStatus("enlaceInvalido");
        return;
      }
      // FA5 y FA6: la contraseña anterior sigue vigente y el enlace, si no venció, también
      setFormError(AUTH_ERROR_MESSAGES[result.error]);
      setValues({ password: "", confirm: "" });
      return;
    }

    // Paso 7 y 8: todas las sesiones quedaron cerradas; se entra con la contraseña nueva
    navigate("/login", { replace: true, state: { notice: PASSWORD_RESET_DONE } });
  }

  return {
    status,
    values,
    errors,
    formError,
    saving,
    canSubmit: status === "listo" && !saving,
    setField,
    submit,
  };
}
