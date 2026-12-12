import { describe, expect, it } from "vitest";
import { morningAnalysisBrands } from "@/lib/brands";

describe("morning analysis brands", () => {
  it("runs every brand with the morning analysis on", () => {
    expect(morningAnalysisBrands(null)).toEqual(["tuego", "cav", "nfc"]);
  });
  it("runs one brand asked for by name", () => {
    expect(morningAnalysisBrands("cav")).toEqual(["cav"]);
    expect(morningAnalysisBrands("nfc")).toEqual(["nfc"]);
    expect(morningAnalysisBrands("openreal")).toEqual(["openreal"]);
  });
  it("ignores an unknown brand name and runs the usual brands", () => {
    expect(morningAnalysisBrands("nope")).toEqual(["tuego", "cav", "nfc"]);
  });
});
