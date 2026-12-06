// HU-1.4: solo un enlace de recuperación habilita cambiar la contraseña sin pedir la actual.
// Supabase emite PASSWORD_RECOVERY al procesar el enlace del correo y SIGNED_IN en cualquier
// otro ingreso, así que la sesión por sí sola no distingue los dos casos.
let recoveryLinkSeen = false;

export function trackAuthEvent(event: string): void {
  if (event === "PASSWORD_RECOVERY") recoveryLinkSeen = true;
}

export function sawRecoveryLink(): boolean {
  return recoveryLinkSeen;
}

// Un enlace sirve una sola vez: consumirlo evita que la pantalla vuelva a habilitarse
export function consumeRecoveryLink(): boolean {
  const seen = recoveryLinkSeen;
  recoveryLinkSeen = false;
  return seen;
}
