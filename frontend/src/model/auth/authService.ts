import { toAuthErrorCode, type AuthErrorCode } from "./authErrors";
import type { Credentials } from "./credentials";
import type { Profile } from "./profile";
import { consumeRecoveryLink, sawRecoveryLink } from "./recoveryLink";
import { supabase } from "./supabase";

type AuthFailure = { ok: false; error: AuthErrorCode };

export type AuthResult = { ok: true } | AuthFailure;

// needsConfirmation: la cuenta existe, pero Supabase pide confirmar el correo antes de abrir la sesión
export type SignUpResult = { ok: true; needsConfirmation: boolean } | AuthFailure;

const NOT_CONFIGURED: AuthFailure = { ok: false, error: "noConfigurado" };

export async function signIn({ email, password }: Credentials): Promise<AuthResult> {
  if (!supabase) return NOT_CONFIGURED;
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return error ? { ok: false, error: toAuthErrorCode(error) } : { ok: true };
}

export async function signUp({ email, password }: Credentials): Promise<SignUpResult> {
  if (!supabase) return NOT_CONFIGURED;
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${window.location.origin}/anfitrion/cuestionarios` },
  });
  if (error) return { ok: false, error: toAuthErrorCode(error) };
  // Con la confirmación por correo activa, Supabase no da error si el correo ya existe:
  // devuelve un usuario sin identidades y sin sesión
  if (!data.session && data.user?.identities?.length === 0) return { ok: false, error: "correoRegistrado" };
  return { ok: true, needsConfirmation: !data.session };
}

// emailPending: Supabase pide confirmar el correo nuevo antes de aplicarlo
export type ProfileResult = { ok: true; emailPending: boolean } | AuthFailure;

// HU-1.5. Si cambia el correo, primero se confirma la identidad con la contraseña actual (FA3);
// después se guardan el nombre y el correo en una sola llamada.
export async function updateProfile(
  currentEmail: string,
  changes: Partial<Profile>,
  password: string,
): Promise<ProfileResult> {
  if (!supabase) return NOT_CONFIGURED;

  if (changes.email) {
    const { error } = await supabase.auth.signInWithPassword({ email: currentEmail, password });
    if (error) return { ok: false, error: toAuthErrorCode(error) };
  }

  // El enlace de confirmación del correo nuevo vuelve a Mi cuenta
  const { data, error } = await supabase.auth.updateUser(
    {
      email: changes.email,
      data: changes.displayName ? { display_name: changes.displayName } : undefined,
    },
    { emailRedirectTo: `${window.location.origin}/anfitrion/cuenta` },
  );
  if (error) return { ok: false, error: toAuthErrorCode(error) };
  return { ok: true, emailPending: Boolean(changes.email) && data.user.email !== changes.email };
}

// othersClosed: false si la contraseña cambió pero no se pudieron cerrar las otras sesiones
export type ChangePasswordResult = { ok: true; othersClosed: boolean } | AuthFailure;

// HU-1.6. Confirma la contraseña actual (FA1), guarda la nueva y después cierra las demás
// sesiones. Si el guardado falla, no se cierra ninguna (FA4). Esta sesión sigue abierta.
export async function changePassword(email: string, current: string, password: string): Promise<ChangePasswordResult> {
  if (!supabase) return NOT_CONFIGURED;

  const verified = await supabase.auth.signInWithPassword({ email, password: current });
  if (verified.error) return { ok: false, error: toAuthErrorCode(verified.error) };

  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { ok: false, error: toAuthErrorCode(error) };

  const closed = await closeOtherSessions();
  return { ok: true, othersClosed: closed.ok };
}

// scope "others": revoca las sesiones de otros dispositivos y conserva la de este
export async function closeOtherSessions(): Promise<AuthResult> {
  if (!supabase) return NOT_CONFIGURED;
  const { error } = await supabase.auth.signOut({ scope: "others" });
  return error ? { ok: false, error: toAuthErrorCode(error) } : { ok: true };
}

export async function signOut(): Promise<AuthResult> {
  if (!supabase) return { ok: true };
  // scope "local": cierra la sesión de este dispositivo y no las de otros (HU-1.3)
  const { error } = await supabase.auth.signOut({ scope: "local" });
  return error ? { ok: false, error: toAuthErrorCode(error) } : { ok: true };
}

// Pantalla a la que vuelve el enlace del correo; la ruta está en app/router.tsx
const RECOVERY_URL = "/recuperar/nueva";

// HU-1.4. El mensaje posterior al envío es el mismo exista o no la cuenta (FA1), por eso un
// fallo que no sea de ritmo o de red se informa como envío correcto: no se revela qué
// correos están registrados.
export async function requestPasswordReset(email: string): Promise<AuthResult> {
  if (!supabase) return NOT_CONFIGURED;
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}${RECOVERY_URL}`,
  });
  if (!error) return { ok: true };

  const code = toAuthErrorCode(error);
  return code === "limite" || code === "red" ? { ok: false, error: code } : { ok: true };
}

// HU-1.4. Solo un enlace de recuperación habilita el cambio. Una sesión normal, aunque
// exista, no sirve: permitiría cambiar la contraseña sin la actual y se saltaría HU-1.6.
// getSession espera a que el cliente termine de procesar la URL del correo.
export async function hasRecoveryLink(): Promise<boolean> {
  if (!supabase) return false;
  await supabase.auth.getSession();
  return sawRecoveryLink();
}

// HU-1.4. Sin enlace válido la pantalla avisa que venció o ya se usó (FA3 y FA4). Al guardar,
// la contraseña anterior deja de valer y se cierran todas las sesiones de la cuenta (paso 7).
export async function completePasswordReset(password: string): Promise<AuthResult> {
  if (!supabase) return NOT_CONFIGURED;
  if (!(await hasRecoveryLink())) return { ok: false, error: "enlaceInvalido" };

  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { ok: false, error: toAuthErrorCode(error) };

  // El enlace se consume aunque falle el cierre de sesiones: no puede reutilizarse
  consumeRecoveryLink();
  // scope "global": cierra también la sesión de la recuperación, así la pantalla siguiente es
  // el inicio de sesión (paso 8). Si falla, la contraseña nueva ya quedó guardada.
  await supabase.auth.signOut({ scope: "global" });
  return { ok: true };
}
