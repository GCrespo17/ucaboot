import { z } from "zod";

// Reglas de correo y contraseña de docs/specs/00-indice.md
export const PASSWORD_POLICY = "Mínimo 8 caracteres, con al menos una letra y un número.";

export const email = z.string().trim().toLowerCase().min(1, "Escribe tu correo.").pipe(z.email("Escribe un correo válido."));

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Escribe tu contraseña."),
});

// HU-1.4 FA2: el correo se valida antes de pedir el enlace; no se simula un envío.
export const resetRequestSchema = z.object({ email });

// Contraseña nueva: la usan el registro (HU-1.1) y el cambio de contraseña (HU-1.6)
export const newPassword = z
  .string()
  .min(1, "Escribe una contraseña.")
  .min(8, PASSWORD_POLICY)
  .regex(/\p{L}/u, PASSWORD_POLICY)
  .regex(/\d/, PASSWORD_POLICY);

export const registerSchema = z
  .object({
    email,
    password: newPassword,
    confirm: z.string().min(1, "Repite la contraseña."),
  })
  .superRefine(({ password, confirm }, ctx) => {
    if (password === confirm) return;
    // HU-1.1 FA2: se señalan los dos campos
    for (const field of ["password", "confirm"]) {
      ctx.addIssue({ code: "custom", path: [field], message: "Las contraseñas no coinciden." });
    }
  });

// Correo ya normalizado y contraseña, tal como salen de los esquemas
export type Credentials = { email: string; password: string };
