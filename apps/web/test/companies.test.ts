import { afterEach, describe, expect, it } from "vitest";
import { brandById, brandEnv, brands, isBrandId, morningAnalysisBrands, setAddedCompanies } from "@/lib/brands";
import { companyId, readLogo, toBrand } from "@/server/companies";

const row = (over: Partial<Parameters<typeof toBrand>[0]> = {}) =>
  toBrand({
    id: "acme",
    name: "Acme Cars",
    schema: "co_acme",
    has_logo: true,
    about: "",
    website: "",
    ga4_property_id: "569288410",
    morning_analysis: false,
    updated_at: "2026-12-12T08:00:00Z",
    ...over,
  });

afterEach(() => setAddedCompanies([]));

describe("added companies", () => {
  it("get an id from their name that no other brand has", () => {
    expect(companyId("Acme Cars", ["tuego", "nfc"])).toBe("acme_cars");
    expect(companyId("NFC", ["tuego", "nfc"])).toBe("nfc_2");
    expect(companyId("3D Homes", [])).toBe("c_3d_homes");
    expect(companyId("Ünïcode Brand!!", [])).toBe("unicode_brand");
    expect(companyId("***", [])).toBe("company");
  });

  it("join the brand list with their own schema, logo address and settings", () => {
    setAddedCompanies([row()]);
    expect(brands().map((b) => b.id)).toEqual(["tuego", "cav", "nfc", "openreal", "acme"]);
    expect(isBrandId("acme")).toBe(true);
    const b = brandById("acme");
    expect(b).toMatchObject({ schema: "co_acme", added: true, about: "Acme Cars", website: "the Acme Cars website forms" });
    expect(b.logo).toBe(`/api/companies/acme/logo?v=${Date.parse("2026-12-12T08:00:00Z")}`);
    expect(brandEnv("acme", "GA4_PROPERTY_ID")).toBe("569288410");
  });

  it("stay out of the daily analysis until it is switched on", () => {
    setAddedCompanies([row(), row({ id: "beta", schema: "co_beta", morning_analysis: true })]);
    expect(morningAnalysisBrands(null)).toEqual(["tuego", "cav", "nfc", "beta"]);
  });

  it("accept a PNG, JPEG or WebP logo up to 800 KB, recognised by its bytes", () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    expect(readLogo(png)).toMatchObject({ type: "image/png" });
    expect(readLogo(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toMatchObject({ type: "image/jpeg" });
    expect(readLogo(Buffer.from("RIFF\0\0\0\0WEBPVP8 ", "latin1"))).toMatchObject({ type: "image/webp" });
    expect(readLogo(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'))).toBe("not_an_image");
    expect(readLogo(Buffer.concat([png, Buffer.alloc(800_001)]))).toBe("too_big");
  });
});
