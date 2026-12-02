import { describe, expect, it } from "vitest";
import { checkImageFile, IMAGE_MAX_BYTES } from "./imageFile";

function file(name: string, type: string, size: number) {
  const blob = new Blob([new Uint8Array(size)], { type });
  return new File([blob], name, { type });
}

describe("checkImageFile", () => {
  it("acepta JPEG, PNG y WebP dentro del límite", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp"] as const) {
      const result = checkImageFile(file("imagen", type, 1024));
      expect(result).toMatchObject({ ok: true, contentType: type });
    }
  });

  it("rechaza un tipo que no es imagen admitida sin llamar al API", () => {
    expect(checkImageFile(file("doc.pdf", "application/pdf", 100))).toEqual({
      ok: false,
      message: "Solo se admiten imágenes JPEG, PNG o WebP.",
    });
  });

  it("acepta un archivo de exactamente 2 MB", () => {
    expect(checkImageFile(file("limite.webp", "image/webp", IMAGE_MAX_BYTES))).toMatchObject({
      ok: true,
      contentType: "image/webp",
    });
  });

  it("rechaza un archivo de más de 2 MB", () => {
    expect(checkImageFile(file("grande.jpg", "image/jpeg", IMAGE_MAX_BYTES + 1))).toEqual({
      ok: false,
      message: "La imagen no puede superar los 2 MB.",
    });
  });
});
