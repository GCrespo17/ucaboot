import { afterEach, describe, expect, it, vi } from "vitest";
import { csvFilename, downloadCsv } from "./exportCsv";

const FINISHED_AT = "2026-11-24T22:15:00.000Z";

describe("csvFilename", () => {
  it("usa el nombre del backend y evita rutas del encabezado", () => {
    expect(csvFilename("ucaboot-2026-11-24.csv", FINISHED_AT)).toBe("ucaboot-2026-11-24.csv");
    expect(csvFilename("C:\\temporal\\otro.csv", FINISHED_AT)).toBe("otro.csv");
    expect(csvFilename("../../otro.csv", FINISHED_AT)).toBe("otro.csv");
  });

  it("usa la fecha UTC de cierre cuando el encabezado no trae nombre", () => {
    expect(csvFilename(null, FINISHED_AT)).toBe("ucaboot-2026-11-24.csv");
  });
});

describe("downloadCsv", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("activa un enlace temporal y libera la URL del archivo después de click", () => {
    vi.useFakeTimers();
    const anchor = {
      href: "",
      download: "",
      rel: "",
      style: { display: "" },
      click: vi.fn(),
      remove: vi.fn(),
    };
    const appendChild = vi.fn();
    const createObjectURL = vi.fn(() => "blob:prueba");
    const revokeObjectURL = vi.fn();

    vi.stubGlobal("document", {
      createElement: vi.fn(() => anchor),
      body: { appendChild },
    });
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });

    const blob = new Blob(["puesto,apodo"], { type: "text/csv" });
    downloadCsv({ blob, filename: "ucaboot-2026-11-24.csv" }, FINISHED_AT);

    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(appendChild).toHaveBeenCalledWith(anchor);
    expect(anchor).toMatchObject({
      href: "blob:prueba",
      download: "ucaboot-2026-11-24.csv",
      rel: "noopener",
    });
    expect(anchor.click).toHaveBeenCalledOnce();
    expect(anchor.remove).toHaveBeenCalledOnce();
    expect(revokeObjectURL).not.toHaveBeenCalled();

    vi.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:prueba");
  });
});
