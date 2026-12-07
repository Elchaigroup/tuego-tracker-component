import { describe, expect, it } from "vitest";
import { morningAnalysisBrands } from "@/lib/brands";

describe("morning analysis brands", () => {
  it("runs every brand with the morning analysis on, and leaves NFC and OpenReal out while it is off", () => {
    expect(morningAnalysisBrands(null)).toEqual(["tuego", "cav"]);
  });
  it("runs one brand asked for by name, even one that is switched off", () => {
    expect(morningAnalysisBrands("cav")).toEqual(["cav"]);
    expect(morningAnalysisBrands("nfc")).toEqual(["nfc"]);
    expect(morningAnalysisBrands("openreal")).toEqual(["openreal"]);
  });
  it("ignores an unknown brand name and runs the usual brands", () => {
    expect(morningAnalysisBrands("nope")).toEqual(["tuego", "cav"]);
  });
});
