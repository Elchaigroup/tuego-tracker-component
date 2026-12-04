import { describe, expect, it } from "vitest";
import { listPath, pageNumbers } from "@/lib/pages";

describe("enquiry page numbers", () => {
  it("shows every page when there are few", () => {
    expect(pageNumbers(1, 1)).toEqual([1]);
    expect(pageNumbers(2, 4)).toEqual([1, 2, 3, 4]);
  });
  it("keeps the first, last, current and neighbours, with gaps", () => {
    expect(pageNumbers(1, 20)).toEqual([1, 2, null, 20]);
    expect(pageNumbers(10, 20)).toEqual([1, null, 9, 10, 11, null, 20]);
    expect(pageNumbers(20, 20)).toEqual([1, null, 19, 20]);
    expect(pageNumbers(4, 20)).toEqual([1, 2, 3, 4, 5, null, 20]); // a gap of one page shows the page instead
  });
});

describe("return path after Remove / Undo", () => {
  it("keeps the list page and filters, drops old notices", () => {
    expect(listPath("/enquiries")).toBe("/enquiries");
    expect(listPath("/enquiries?status=new&page=3")).toBe("/enquiries?status=new&page=3");
    expect(listPath("/enquiries?page=2&removed=abc&notice=test_marked")).toBe("/enquiries?page=2");
  });
  it("never leaves the enquiries list", () => {
    for (const bad of ["https://evil.example/enquiries", "//evil.example", "/settings", "/enquiries/123", "/enquiriesx", null, ""]) {
      expect(listPath(bad)).toBeNull();
    }
  });
});
