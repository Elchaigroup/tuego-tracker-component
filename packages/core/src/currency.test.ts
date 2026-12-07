import { describe, expect, it } from "vitest";
import { AED_PER_USD, toAed } from "./metrics";

describe("toAed", () => {
  it("converts USD at the dirham's fixed peg and leaves AED as it is", () => {
    expect(AED_PER_USD).toBe(3.6725);
    expect(toAed(6.16, "USD")).toEqual({ amount: 22.62, currency: "AED" });
    expect(toAed(34.99, "AED")).toEqual({ amount: 34.99, currency: "AED" });
    expect(toAed(10, null)).toEqual({ amount: 10, currency: "AED" });
  });
});
