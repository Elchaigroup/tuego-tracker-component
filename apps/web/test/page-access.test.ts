import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** Next.js renders a page alongside its layout, so the layout's requireUser() does not stop the page from running. */
const root = fileURLToPath(new URL("../src/app/(app)", import.meta.url));
const pages = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => /(^|[\\/])page\.tsx$/.test(f));

describe("signed-in pages", () => {
  it("finds the pages", () => expect(pages.length).toBeGreaterThan(10));

  it.each(pages)("%s checks the user itself", (file) => {
    expect(readFileSync(join(root, file), "utf8")).toMatch(/await require(User|Admin)\(\)/);
  });
});
