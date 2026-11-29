// Validación cliente de imágenes de portada y pregunta (HU-2.6 y HU-3.5 FA1).
export const IMAGE_MAX_BYTES = 2 * 1024 * 1024;

export const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp";

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export type ImageFileCheck =
  | { ok: true; file: File; contentType: string }
  | { ok: false; message: string };

export function checkImageFile(file: File): ImageFileCheck {
  if (!IMAGE_TYPES.has(file.type)) {
    return { ok: false, message: "Solo se admiten imágenes JPEG, PNG o WebP." };
  }
  if (file.size > IMAGE_MAX_BYTES) {
    return { ok: false, message: "La imagen no puede superar los 2 MB." };
  }
  return { ok: true, file, contentType: file.type };
}
