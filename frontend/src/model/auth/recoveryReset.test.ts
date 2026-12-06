import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./supabase", () => ({
  supabase: {
    auth: {
      getSession: vi.fn(),
      updateUser: vi.fn(),
      signOut: vi.fn(),
    },
  },
  isAuthConfigured: true,
}));

const { supabase } = await import("./supabase");
const { completePasswordReset } = await import("./authService");
const { trackAuthEvent, consumeRecoveryLink } = await import("./recoveryLink");

type Mocked = { getSession: ReturnType<typeof vi.fn>; updateUser: ReturnType<typeof vi.fn>; signOut: ReturnType<typeof vi.fn> };
const auth = (supabase as unknown as { auth: Mocked }).auth;

// HU-1.4: el cambio de contraseña solo se habilita con el enlace del correo, nunca por tener
// una sesión abierta. Si una sesión normal alcanzara, se saltaría la reautenticación de HU-1.6.
describe("completePasswordReset (HU-1.4)", () => {
  beforeEach(() => {
    consumeRecoveryLink();
    vi.clearAllMocks();
    // Hay una sesión abierta en los dos casos: lo que decide es el enlace, no la sesión
    auth.getSession.mockResolvedValue({ data: { session: { access_token: "token" } }, error: null });
    auth.updateUser.mockResolvedValue({ data: { user: {} }, error: null });
    auth.signOut.mockResolvedValue({ error: null });
  });

  it("rechaza el cambio con una sesión normal y sin enlace (FA3 y FA4)", async () => {
    await expect(completePasswordReset("nueva1234")).resolves.toEqual({ ok: false, error: "enlaceInvalido" });
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("rechaza el cambio cuando el último evento de sesión no es de recuperación", async () => {
    trackAuthEvent("SIGNED_IN");
    await expect(completePasswordReset("nueva1234")).resolves.toEqual({ ok: false, error: "enlaceInvalido" });
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("guarda la contraseña y cierra todas las sesiones con un enlace válido (paso 7)", async () => {
    trackAuthEvent("PASSWORD_RECOVERY");

    await expect(completePasswordReset("nueva1234")).resolves.toEqual({ ok: true });
    expect(auth.updateUser).toHaveBeenCalledWith({ password: "nueva1234" });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "global" });
  });

  it("consume el enlace: un segundo intento ya no habilita la pantalla", async () => {
    trackAuthEvent("PASSWORD_RECOVERY");
    await completePasswordReset("nueva1234");

    await expect(completePasswordReset("otra1234")).resolves.toEqual({ ok: false, error: "enlaceInvalido" });
    expect(auth.updateUser).toHaveBeenCalledTimes(1);
  });
});
