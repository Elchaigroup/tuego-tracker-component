import { describe, expect, it } from "vitest";
import { enquiryPayloadSchema, gpuCapacityPayloadSchema, ingestPayloadSchema, looksLikeTestSubmission, walkthroughPayloadSchema } from "./ingest-schema";
import { formatGpuRequest } from "./types";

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

const envelope = {
  submission_id: "7f3c2a10-4b5d-4e6f-8a9b-0c1d2e3f4a5b",
  submitted_at: "2026-12-01T09:30:00.000Z",
  attribution: { utm_source: "google", utm_campaign: "cav_gpu" },
  consent: { analytics: true, marketing: false },
  honeypot: "",
};

const walkthrough = (fields: Record<string, unknown> = {}) => ({
  ...envelope,
  site: "tuego.ai",
  form: "walkthrough",
  fields: {
    full_name: "Layla Haddad",
    work_email: "layla@acme.ae",
    company: "Acme Trading",
    role: "COO",
    city: "dubai",
    company_size: "51-200",
    workflow: "operations",
    improve: "Approvals",
    phone: "",
    ...fields,
  },
});

const gpuCapacity = (fields: Record<string, unknown> = {}) => ({
  ...envelope,
  site: "centeraivision.com",
  form: "gpu_capacity",
  fields: {
    full_name: "Omar Nasser",
    work_email: "omar@uni.ac.ae",
    company: "Khalifa University",
    org_type: "university",
    gpu: "H200",
    gpu_count: 100,
    duration: "1–3 months",
    start: "2027-01",
    notes: "Training a 70B model",
    phone: "",
    ...fields,
  },
});

describe("enquiryPayloadSchema: walkthrough (TUEGO) is unchanged", () => {
  it("accepts the walkthrough payload with the same output as before", () => {
    const r = enquiryPayloadSchema.parse(walkthrough());
    expect(r.form).toBe("walkthrough");
    if (r.form !== "walkthrough") throw new Error("narrowing");
    expect(r.fields).toEqual({
      full_name: "Layla Haddad",
      work_email: "layla@acme.ae",
      company: "Acme Trading",
      role: "COO",
      city: "dubai",
      company_size: "51-200",
      workflow: "operations",
      improve: "Approvals",
      phone: null,
    });
    expect(walkthroughPayloadSchema.parse(walkthrough())).toEqual(r);
  });

  it("still requires role, city, company size and workflow, with the same field paths", () => {
    const r = enquiryPayloadSchema.safeParse(walkthrough({ role: "", city: "sharjah", company_size: undefined, workflow: "gpu" }));
    expect(r.success).toBe(false);
    expect(r.error!.issues.map((i) => i.path.join("."))).toEqual(
      expect.arrayContaining(["fields.role", "fields.city", "fields.company_size", "fields.workflow"]),
    );
  });

  it("does not accept GPU fields in place of the walkthrough ones", () => {
    const { fields } = gpuCapacity();
    expect(enquiryPayloadSchema.safeParse({ ...walkthrough(), fields }).success).toBe(false);
  });

  it("rejects an unknown form", () => {
    expect(enquiryPayloadSchema.safeParse({ ...walkthrough(), form: "contact" }).success).toBe(false);
  });
});

describe("enquiryPayloadSchema: gpu_capacity (Center AI Vision)", () => {
  it("accepts a valid request", () => {
    const r = enquiryPayloadSchema.parse(gpuCapacity());
    expect(r.form).toBe("gpu_capacity");
    if (r.form !== "gpu_capacity") throw new Error("narrowing");
    expect(r.fields).toEqual({
      full_name: "Omar Nasser",
      work_email: "omar@uni.ac.ae",
      company: "Khalifa University",
      org_type: "university",
      gpu: "H200",
      gpu_count: 100,
      duration: "1–3 months",
      start: "2027-01",
      notes: "Training a 70B model",
      phone: null,
      role: null,
    });
  });

  it("treats empty or missing optional fields as null", () => {
    const r = gpuCapacityPayloadSchema.parse(gpuCapacity({ start: "", notes: undefined, role: null, phone: undefined }));
    expect(r.fields).toMatchObject({ start: null, notes: null, role: null, phone: null });
    expect(gpuCapacityPayloadSchema.parse(gpuCapacity({ start: null, role: "Head of AI" })).fields).toMatchObject({ start: null, role: "Head of AI" });
  });

  it("does not need role, city, company size or workflow", () => {
    expect(enquiryPayloadSchema.safeParse(gpuCapacity({ role: undefined })).success).toBe(true);
  });

  const issuesFor = (fields: Record<string, unknown>) => {
    const r = enquiryPayloadSchema.safeParse(gpuCapacity(fields));
    expect(r.success).toBe(false);
    return r.error!.issues.map((i) => i.path.join("."));
  };

  it("rejects a missing or invalid gpu_count", () => {
    expect(issuesFor({ gpu_count: undefined })).toContain("fields.gpu_count");
    expect(issuesFor({ gpu_count: 0 })).toContain("fields.gpu_count");
    expect(issuesFor({ gpu_count: 2.5 })).toContain("fields.gpu_count");
    expect(issuesFor({ gpu_count: 100001 })).toContain("fields.gpu_count");
    expect(issuesFor({ gpu_count: "100" })).toContain("fields.gpu_count");
  });

  it("rejects a bad org_type, gpu, duration, start or email", () => {
    expect(issuesFor({ org_type: "government" })).toContain("fields.org_type");
    expect(issuesFor({ gpu: "" })).toContain("fields.gpu");
    expect(issuesFor({ gpu: "x".repeat(61) })).toContain("fields.gpu");
    expect(issuesFor({ duration: undefined })).toContain("fields.duration");
    expect(issuesFor({ start: "2027-13" })).toContain("fields.start");
    expect(issuesFor({ start: "January 2027" })).toContain("fields.start");
    expect(issuesFor({ work_email: "nope" })).toContain("fields.work_email");
    expect(issuesFor({ notes: "x".repeat(5001) })).toContain("fields.notes");
  });
});

describe("formatGpuRequest", () => {
  it("writes the request on one line", () => {
    expect(formatGpuRequest({ gpu: "H200", gpu_count: 100, duration: "1–3 months", start: "2027-01" })).toBe("100 × H200 · 1–3 months · from 2027-01");
    expect(formatGpuRequest({ gpu: "Not sure yet", gpu_count: 8, duration: "Ongoing", start: null })).toBe("8 × Not sure yet · Ongoing");
  });
});

describe("NFC form emails", () => {
  // The dealer application only: a full buyer request is refused whatever its email (below).
  const nfc = (work_email: string) => ({
    ...envelope,
    site: "nfcars.ai",
    form: "pilot_application",
    fields: { work_email, company: "Prestige Motors" },
  });
  const accepts = (work_email: string) => enquiryPayloadSchema.safeParse(nfc(work_email)).success;

  it("accepts every address the NFC website accepts", () => {
    for (const email of ["sales@prestige-motors.ae", "o'brien+cars@dealer.ae", "a/b@dealer.ae", "x!y#z%&*=?^{|}~@dealer.ae", "first.last@mail.dealer.ae", "  Sales@Dealer.AE ", "a\u0080b@dealer.ae", "a\ufeffb@dealer.ae", "\ufeff@dealer.ae"]) {
      expect(accepts(email), email).toBe(true);
    }
  });

  it("refuses what the NFC website refuses", () => {
    for (const email of ["nope", "a..b@dealer.ae", ".a@dealer.ae", "a.@dealer.ae", "a b@dealer.ae", "x:victim@dealer.ae", "a<b@dealer.ae", "a@b@dealer.ae", "a@dealer", "a\u2028b@dealer.ae", "a\u0085b@dealer.ae", "a\u00a0b@dealer.ae", "a\u0007b@dealer.ae", "\u00a0a@dealer.ae", `${"a".repeat(65)}@dealer.ae`]) {
      expect(accepts(email), email).toBe(false);
    }
  });
});

describe("ingestPayloadSchema: NFC buyer requests arrive only as the minimum record", () => {
  const buyer = (marketing: boolean) => ({
    ...envelope,
    site: "nfcars.ai",
    form: "buyer_request",
    fields: { full_name: "Synthetic Buyer", work_email: "synthetic.buyer@nfc-test.ae", make_and_model: "Synthetic Car 1" },
    consent: { analytics: false, marketing },
  });

  it.each([true, false])("refuses a full buyer request (marketing consent %s) on its form", (marketing) => {
    for (const schema of [ingestPayloadSchema, enquiryPayloadSchema]) {
      const r = schema.safeParse(buyer(marketing));
      expect(r.success).toBe(false);
      expect(r.error!.issues.map((i) => i.path.join("."))).toEqual(["form"]);
    }
  });

  it("still accepts NFC's dealer application", () => {
    const dealer = { ...buyer(true), form: "pilot_application", fields: { work_email: "dealer@nfc-test.ae", company: "Synthetic Motors" } };
    expect(ingestPayloadSchema.parse(dealer).form).toBe("pilot_application");
  });
});
