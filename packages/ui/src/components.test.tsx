import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { buildPerformanceReport, type Enquiry } from "@tuego/core";
import { CampaignPerformance, CostPerQualifiedEnquiryCard, EnquiryReview, EnquiryTable, NFC_QUALIFICATION } from "./index";
import { translatorFor } from "./i18n";

afterEach(cleanup);

describe("CostPerQualifiedEnquiryCard", () => {
  it("shows the cost and flags it above the benchmark", () => {
    const { container } = render(<CostPerQualifiedEnquiryCard spend={900} qualifiedContacts={3} />);
    expect(screen.getByText(/AED\s300\.00/)).toBeTruthy();
    expect(screen.getByText(/Above the AED\s200\.00 benchmark/)).toBeTruthy();
    expect(container.querySelector(".tt-kpi-over")).not.toBeNull();
  });
  it("is within the benchmark at or below US$200", () => {
    render(<CostPerQualifiedEnquiryCard spend={400} qualifiedContacts={2} />);
    expect(screen.getByText(/Within the/)).toBeTruthy();
  });
});

describe("CampaignPerformance", () => {
  it("counts distinct ad IDs across the displayed campaigns", () => {
    const report = buildPerformanceReport(
      ["first", "second"].flatMap((campaignId) =>
        [null, 1, 2, 3].map((n) => ({
          platform: "meta" as const,
          campaignId,
          campaignName: campaignId,
          utmCampaign: campaignId,
          creativeId: n === null ? null : `${campaignId}-${n}`,
          creativeName: n === null ? null : `Video ${n}`,
          utmContent: null,
          spend: 0,
          impressions: 0,
          clicks: 0,
          conversions: 0,
        })),
      ),
      [],
    );
    render(<CampaignPerformance report={report} />);
    expect(screen.getByText("6 ads")).toBeTruthy();
    expect(screen.getAllByText("Video 1")).toHaveLength(2);
  });

  it("shows performance without an unapproved budget threshold", () => {
    const report = buildPerformanceReport(
      [
        { platform: "linkedin", campaignId: "1", campaignName: "Expensive", utmCampaign: "exp", creativeId: null, utmContent: null, spend: 1000, impressions: 1, clicks: 1, conversions: 0 },
        { platform: "linkedin", campaignId: "2", campaignName: "Cheap", utmCampaign: "cheap", creativeId: null, utmContent: null, spend: 100, impressions: 1, clicks: 1, conversions: 0 },
      ],
      [
        { contactId: "a", utmSource: "linkedin", utmMedium: "paid_social", utmCampaign: "exp", utmContent: null, status: "qualified", isSpam: false },
        { contactId: "b", utmSource: "linkedin", utmMedium: "paid_social", utmCampaign: "cheap", utmContent: null, status: "qualified", isSpam: false },
      ],
    );
    const { container } = render(<CampaignPerformance report={report} showCreatives={false} />);
    const over = [...container.querySelectorAll("tbody tr.tt-row-over")].map((r) => r.textContent);
    expect(over).toHaveLength(0);
    expect(screen.getByText("Outbound clicks")).toBeTruthy();
    expect(screen.getByText("Walkthroughs held")).toBeTruthy();
  });
});

describe("EnquiryTable", () => {
  it("links rows through getHref and marks repeat contacts", () => {
    render(
      <EnquiryTable
        getHref={(e) => `/enquiries/${e.id}`}
        enquiries={[
          {
            id: "e1", submittedAt: "2026-11-20T09:00:00Z", fullName: "Sample Person", company: "Sample Co", role: "COO",
            city: "dubai", companySize: "51-200", workflow: "operations", utmCampaign: "launch", utmContent: "video_a",
            status: "new", reviewer: null, isSpam: false, repeatContact: true,
          },
        ]}
      />,
    );
    expect(screen.getByText("Sample Person").closest("a")?.getAttribute("href")).toBe("/enquiries/e1");
    expect(screen.getByText("Repeat contact")).toBeTruthy();
  });

  it("shows a GPU capacity request and hides the walkthrough columns when there are only GPU requests", () => {
    render(
      <EnquiryTable
        enquiries={[
          {
            id: "g1", submittedAt: "2026-11-21T08:00:00Z", fullName: "Omar Nasser", company: "Khalifa University", role: null,
            city: null, companySize: null, workflow: null, utmCampaign: null, utmContent: null, status: "new", reviewer: null, isSpam: false, repeatContact: false,
            details: { org_type: "university", gpu: "H200", gpu_count: 100, duration: "1–3 months", start: "2027-01", notes: null },
          },
        ]}
      />,
    );
    expect(screen.getByText("100 × H200 · 1–3 months · from 2027-01")).toBeTruthy();
    expect(screen.getByText("University")).toBeTruthy();
    expect(screen.getByText("Khalifa University", { selector: ".tt-sub" })).toBeTruthy();
    expect(screen.queryByText("City")).toBeNull();
    expect(screen.getByText("Request")).toBeTruthy();
  });
});

describe("EnquiryReview", () => {
  it("asks Yes or No for each NFC point inside the form, and shows the saved answers", () => {
    const enquiry: Enquiry = {
      id: "e2", submissionId: "s2", contactId: "c2", submittedAt: "2026-12-20T09:00:00Z", receivedAt: "2026-12-20T09:00:00Z",
      site: "nfcars.ai", form: "pilot_application", fullName: "Sample Dealer", workEmail: "sample@dealer.ae", company: "Sample Motors", role: "",
      city: null, companySize: null, workflow: null, attribution: {}, consentAnalytics: false, consentMarketing: false,
      isSpam: false, repeatContact: false,
      review: { status: "new", reviewer: null, reason: null, salesConversationHeld: false, agreedNextStep: null, decisionRole: "unknown", workflowFit: "unknown", checklist: ["yes", "", "no"] },
    };
    render(<EnquiryReview enquiry={enquiry} reviewers={[]} action={() => {}} criteria={NFC_QUALIFICATION} />);
    const form = screen.getByRole("button", { name: "Save review" }).closest("form")!;
    const data = new FormData(form);
    expect(data.get("checklistCount")).toBe(String(NFC_QUALIFICATION.checklist.length));
    expect(data.get("checklist_0")).toBe("yes");
    expect(data.get("checklist_1")).toBeNull();
    expect(data.get("checklist_2")).toBe("no");
    for (const point of NFC_QUALIFICATION.checklist) expect(screen.getByRole("group", { name: point })).toBeTruthy();
  });

  it("keeps NFC's points as a plain list on a buyer request, with nothing to answer", () => {
    const enquiry: Enquiry = {
      id: "e4", submissionId: "s4", contactId: "c4", submittedAt: "2026-12-20T09:00:00Z", receivedAt: "2026-12-20T09:00:00Z",
      site: "nfcars.ai", form: "buyer_request", fullName: "Sample Buyer", workEmail: "buyer@example.ae", company: "", role: "",
      city: null, companySize: null, workflow: null, attribution: {}, consentAnalytics: false, consentMarketing: false,
      isSpam: false, repeatContact: false,
      review: { status: "new", reviewer: null, reason: null, salesConversationHeld: false, agreedNextStep: null, decisionRole: "unknown", workflowFit: "unknown" },
    };
    render(<EnquiryReview enquiry={enquiry} reviewers={[]} action={() => {}} criteria={NFC_QUALIFICATION} />);
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByText(NFC_QUALIFICATION.checklist[0]!)).toBeTruthy();
  });

  it("keeps TUEGO's checklist as a plain list, with nothing to answer", () => {
    const enquiry: Enquiry = {
      id: "e3", submissionId: "s3", contactId: "c3", submittedAt: "2026-12-20T09:00:00Z", receivedAt: "2026-12-20T09:00:00Z",
      site: "tuego.ai", form: "walkthrough", fullName: "Sample Person", workEmail: "sample@acme.ae", company: "Sample Co", role: "COO",
      city: "dubai", companySize: "51-200", workflow: "operations", attribution: {}, consentAnalytics: false, consentMarketing: false,
      isSpam: false, repeatContact: false,
      review: { status: "new", reviewer: null, reason: null, salesConversationHeld: false, agreedNextStep: null, decisionRole: "unknown", workflowFit: "unknown" },
    };
    render(<EnquiryReview enquiry={enquiry} reviewers={[]} action={() => {}} />);
    expect(screen.queryByRole("radio")).toBeNull();
    expect(new FormData(screen.getByRole("button", { name: "Save review" }).closest("form")!).get("checklistCount")).toBeNull();
  });

  it("offers a separate, translated test action only if the app allows it", () => {
    const enquiry: Enquiry = {
      id: "e1", submissionId: "s1", contactId: "c1", submittedAt: "2026-11-20T09:00:00Z", receivedAt: "2026-11-20T09:00:00Z",
      site: "tuego.ai", form: "walkthrough", fullName: "Sample Person", workEmail: "sample@acme.ae", company: "Sample Co", role: "COO",
      city: "dubai", companySize: "51-200", workflow: "operations", attribution: {}, consentAnalytics: false, consentMarketing: false,
      isSpam: false, repeatContact: false,
      review: { status: "new", reviewer: null, reason: null, salesConversationHeld: false, agreedNextStep: null, decisionRole: "unknown", workflowFit: "unknown" },
    };
    const t = translatorFor("it");
    const action = () => {};
    const { rerender } = render(<EnquiryReview enquiry={enquiry} reviewers={[]} testStatusAction={action} t={t} />);
    const mark = screen.getByRole("button", { name: "Segna come test" });
    expect(new FormData(mark.closest("form")!).get("isTest")).toBe("true");
    rerender(<EnquiryReview enquiry={{ ...enquiry, test: true }} reviewers={[]} testStatusAction={action} t={t} />);
    const restore = screen.getByRole("button", { name: "Ripristina nei report" });
    expect(new FormData(restore.closest("form")!).get("isTest")).toBe("false");
    expect(screen.getByText("Richiesta di prova esclusa dai report")).toBeTruthy();
    rerender(<EnquiryReview enquiry={{ ...enquiry, test: true }} reviewers={[]} t={t} />);
    expect(screen.queryByRole("button", { name: "Ripristina nei report" })).toBeNull();
  });

  it("shows a GPU capacity request in Italian instead of city, size and workflow", () => {
    const enquiry: Enquiry = {
      id: "g1", submissionId: "s2", contactId: "c2", submittedAt: "2026-11-21T08:00:00Z", receivedAt: "2026-11-21T08:00:00Z",
      site: "centeraivision.com", form: "gpu_capacity", fullName: "Omar Nasser", workEmail: "omar@uni.ac.ae", company: "Khalifa University", role: null,
      city: null, companySize: null, workflow: null, attribution: {}, consentAnalytics: false, consentMarketing: false, isSpam: false, repeatContact: false,
      details: { org_type: "research_lab", gpu: "H100", gpu_count: 8, duration: "Ongoing", start: "2027-02", notes: "Inference cluster" },
      review: { status: "new", reviewer: null, reason: null, salesConversationHeld: false, agreedNextStep: null, decisionRole: "unknown", workflowFit: "unknown" },
    };
    render(<EnquiryReview enquiry={enquiry} reviewers={[]} t={translatorFor("it")} />);
    expect(screen.getByText("Richiesta GPU")).toBeTruthy();
    expect(screen.getByText("8 × H100 · Ongoing · da 2027-02")).toBeTruthy();
    expect(screen.getByText("Laboratorio di ricerca")).toBeTruthy();
    expect(screen.getByText("Inference cluster")).toBeTruthy();
    expect(screen.queryByText("Città")).toBeNull();
  });

  it("shows NFC's criteria instead of TUEGO's only when given them", () => {
    const enquiry: Enquiry = {
      id: "n1", submissionId: "s3", contactId: "c3", submittedAt: "2026-12-14T08:00:00Z", receivedAt: "2026-12-14T08:00:00Z",
      site: "nfcars.ai", form: "walkthrough", fullName: "Sample Dealer", workEmail: "sales@dealer.example", company: "Sample Motors", role: "Sales manager",
      city: "dubai", companySize: null, workflow: null, attribution: {}, consentAnalytics: false, consentMarketing: false, isSpam: false, repeatContact: false,
      review: { status: "new", reviewer: null, reason: null, salesConversationHeld: false, agreedNextStep: null, decisionRole: "unknown", workflowFit: "fits" },
    };
    const { rerender } = render(<EnquiryReview enquiry={enquiry} reviewers={[]} />);
    expect(screen.getByText("Decide whether the workflow fits TUEGO.")).toBeTruthy();
    expect(screen.getByRole("option", { name: "Fits TUEGO" })).toBeTruthy();
    expect(screen.queryByText("A UAE premium or collector-car dealership.")).toBeNull();

    rerender(<EnquiryReview enquiry={enquiry} reviewers={[]} criteria={NFC_QUALIFICATION} />);
    expect(screen.queryByText("Decide whether the workflow fits TUEGO.")).toBeNull();
    expect(screen.queryByText("Check the company size.")).toBeNull();
    expect(screen.getByText("A UAE premium or collector-car dealership.")).toBeTruthy();
    expect(screen.getByText("A relevant commercial contact at the dealership.")).toBeTruthy();
    expect(screen.getByText("A car that has been sitting in stock or a local offer nearing expiry increases priority. Neither is a requirement.")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "NFC's criteria" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Meets NFC's criteria" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "Fits TUEGO" })).toBeNull();

    rerender(<EnquiryReview enquiry={enquiry} reviewers={[]} criteria={NFC_QUALIFICATION} t={translatorFor("it")} />);
    expect(screen.getByText("Un concessionario negli EAU di auto premium o da collezione.")).toBeTruthy();
    expect(screen.getByRole("option", { name: "Soddisfa i criteri di NFC" })).toBeTruthy();
  });

  it("shows Unassigned on a record with no reviewer and the saved reviewer on an assigned one", () => {
    const enquiry: Enquiry = {
      id: "r1", submissionId: "s4", contactId: "c4", submittedAt: "2026-12-21T08:00:00Z", receivedAt: "2026-12-21T08:00:00Z",
      site: "nfcars.ai", form: "walkthrough", fullName: "QA Dealer", workEmail: "qa@dealer.example", company: "QA Motors", role: null,
      city: null, companySize: null, workflow: null, attribution: {}, consentAnalytics: false, consentMarketing: false, isSpam: false, repeatContact: false,
      review: { status: "new", reviewer: null, reason: null, salesConversationHeld: false, agreedNextStep: null, decisionRole: "unknown", workflowFit: "unknown" },
    };
    const reviewers = [{ email: "a@elchaigroup.com", name: "Reviewer A" }, { email: "b@elchaigroup.com", name: null }];
    render(<EnquiryReview enquiry={enquiry} reviewers={reviewers} />);
    expect((screen.getByRole("combobox", { name: "Reviewer" }) as HTMLSelectElement).value).toBe("");
    expect((screen.getByRole("option", { name: "Unassigned" }) as HTMLOptionElement).selected).toBe(true);
    cleanup();

    render(<EnquiryReview enquiry={{ ...enquiry, review: { ...enquiry.review, reviewer: "b@elchaigroup.com" } }} reviewers={reviewers} />);
    expect((screen.getByRole("combobox", { name: "Reviewer" }) as HTMLSelectElement).value).toBe("b@elchaigroup.com");
    cleanup();

    render(<EnquiryReview enquiry={enquiry} reviewers={reviewers} t={translatorFor("it")} />);
    expect((screen.getByRole("option", { name: "Non assegnato" }) as HTMLOptionElement).selected).toBe(true);
  });
});

describe("CampaignStatusBadge", () => {
  it("maps each platform's statuses to Active, Paused or Ended", async () => {
    const { campaignState } = await import("./StatusBadge");
    expect(campaignState("ENABLED")).toBe("active"); // Google
    expect(campaignState("ACTIVE")).toBe("active"); // LinkedIn, Meta
    expect(campaignState("PAUSED")).toBe("paused");
    expect(campaignState("COMPLETED")).toBe("ended");
    expect(campaignState("REMOVED")).toBe("ended");
    expect(campaignState(null)).toBe("unknown");
  });
});
