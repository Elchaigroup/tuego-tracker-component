import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("HR tracker deployment", () => {
  it("has only the HR brand, in the public schema", async () => {
    vi.stubEnv("TRACKER_INSTANCE", "hr");
    vi.resetModules();
    const b = await import("../src/lib/brands");
    expect(b.BUILT_IN_BRANDS.map((x) => [x.id, x.schema])).toEqual([["hr", "public"]]);
    expect(b.DEFAULT_BRAND).toBe("hr");
    expect(b.isBrandId("tuego")).toBe(false);
  });
  it("leaves the main tracker's brands alone", async () => {
    vi.resetModules();
    const b = await import("../src/lib/brands");
    expect(b.BUILT_IN_BRANDS.map((x) => x.id)).toEqual(["tuego", "cav", "nfc", "openreal"]);
    expect(b.DEFAULT_BRAND).toBe("tuego");
  });
});
