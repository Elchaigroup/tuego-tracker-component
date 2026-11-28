import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { buildPerformanceReport, type Enquiry } from "@tuego/core";
import { CampaignPerformance, CostPerQualifiedEnquiryCard, EnquiryReview, EnquiryTable } from "./index";
import { translatorFor } from "./i18n";

afterEach(cleanup);

describe("CostPerQualifiedEnquiryCard", () => {
  it("shows the cost and flags it above the benchmark", () => {
    const { container } = render(<CostPerQualifiedEnquiryCard spend={900} qualifiedContacts={3} />);
    expect(screen.getByText("$300.00")).toBeTruthy();
    expect(screen.getByText(/Above the \$200.00 benchmark/)).toBeTruthy();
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
});

describe("EnquiryReview", () => {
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
