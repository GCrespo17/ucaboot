import { useState, type FormEvent } from "react";
import { AUTH_ERROR_MESSAGES } from "../../model/auth/authErrors";
import { requestPasswordReset } from "../../model/auth/authService";
import { resetRequestSchema } from "../../model/auth/credentials";
import { isAuthConfigured } from "../../model/auth/supabase";
import { fieldErrors, type FieldErrors } from "../../model/forms";

type Field = "email";

// HU-1.4: pedir el enlace de un solo uso. El mensaje de éxito es el mismo exista o no la
// cuenta (FA1), así que la pantalla nunca confirma si un correo está registrado.
export function useResetPasswordRequestViewModel() {
  const [values, setValues] = useState<Record<Field, string>>({ email: "" });
  const [errors, setErrors] = useState<FieldErrors<Field>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  function setField(field: Field, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;

    // FA2: un correo vacío o con formato inválido no dispara ningún envío
    const parsed = resetRequestSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }

    setErrors({});
    setFormError(null);
    setSending(true);
    const result = await requestPasswordReset(parsed.data.email);
    setSending(false);

    // FA6: si el envío se limita o la red falla, se avisa y se puede reintentar
    if (!result.ok) {
      setFormError(AUTH_ERROR_MESSAGES[result.error]);
      return;
    }
    setSent(true);
  }

  return {
    values,
    errors,
    formError,
    sending,
    sent,
    notice: isAuthConfigured ? null : AUTH_ERROR_MESSAGES.noConfigurado,
    canSubmit: isAuthConfigured && !sending,
    setField,
    submit,
  };
}
