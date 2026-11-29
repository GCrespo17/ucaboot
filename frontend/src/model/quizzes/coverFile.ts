// Validación cliente de la portada (HU-2.6 FA1): no se llama al API si el archivo no sirve.
export const COVER_MAX_BYTES = 2 * 1024 * 1024;

export const COVER_ACCEPT = "image/jpeg,image/png,image/webp";

const COVER_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export type CoverFileCheck =
  | { ok: true; file: File; contentType: string }
  | { ok: false; message: string };

export function checkCoverFile(file: File): CoverFileCheck {
  if (!COVER_TYPES.has(file.type)) {
    return { ok: false, message: "Solo se admiten imágenes JPEG, PNG o WebP." };
  }
  if (file.size > COVER_MAX_BYTES) {
    return { ok: false, message: "La imagen no puede superar los 2 MB." };
  }
  return { ok: true, file, contentType: file.type };
}
