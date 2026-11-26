import { describe, expect, it } from "vitest";
import { looksLikeTestSubmission } from "./ingest-schema";

const sub = (work_email: string, full_name = "Layla Haddad", company = "Acme Trading") => ({ work_email, full_name, company });

describe("looksLikeTestSubmission", () => {
  it("flags QA submissions", () => {
    expect(looksLikeTestSubmission(sub("tuego-qa-google-accepted@example.com", "TUEGO QA Test"))).toBe(true);
    expect(looksLikeTestSubmission(sub("someone@example.org"))).toBe(true);
    expect(looksLikeTestSubmission(sub("dev@mail.test"))).toBe(true);
    expect(looksLikeTestSubmission(sub("layla@acme.ae", "TUEGO QA Test"))).toBe(true);
    expect(looksLikeTestSubmission(sub("layla@acme.ae", "Layla", "qa-test"))).toBe(true);
    expect(looksLikeTestSubmission(sub("layla@acme.ae", "Test"))).toBe(true);
  });

  it("keeps real prospects", () => {
    expect(looksLikeTestSubmission(sub("layla@acme.ae"))).toBe(false);
    expect(looksLikeTestSubmission(sub("hr@examples.com"))).toBe(false);
    expect(looksLikeTestSubmission(sub("ops@testing-labs.ae", "Omar Test", "Contest Media"))).toBe(false);
    expect(looksLikeTestSubmission(sub("qa@acme.ae", "Head of QA"))).toBe(false);
  });
});
