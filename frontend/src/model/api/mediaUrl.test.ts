import { afterEach, describe, expect, it, vi } from "vitest";

describe("mediaUrl", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock("./config");
  });

  it("deja pasar una URL absoluta", async () => {
    vi.doMock("./config", () => ({ API_URL: "http://api.test" }));
    const { mediaUrl } = await import("./mediaUrl");
    expect(mediaUrl("https://cdn.example/cover.jpg")).toBe("https://cdn.example/cover.jpg");
  });

  it("prefija una ruta relativa con API_URL", async () => {
    vi.doMock("./config", () => ({ API_URL: "http://api.test" }));
    const { mediaUrl } = await import("./mediaUrl");
    expect(mediaUrl("/api/files/a.jpg")).toBe("http://api.test/api/files/a.jpg");
  });

  it("con same-origin deja la ruta relativa", async () => {
    vi.doMock("./config", () => ({ API_URL: "" }));
    const { mediaUrl } = await import("./mediaUrl");
    expect(mediaUrl("/api/files/a.jpg")).toBe("/api/files/a.jpg");
  });

  it("devuelve null sin URL", async () => {
    vi.doMock("./config", () => ({ API_URL: "http://api.test" }));
    const { mediaUrl } = await import("./mediaUrl");
    expect(mediaUrl(null)).toBeNull();
    expect(mediaUrl(undefined)).toBeNull();
  });
});
