import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { buildPerformanceReport } from "@tuego/core";
import { CampaignPerformance, CostPerQualifiedEnquiryCard, EnquiryTable } from "./index";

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
  it("highlights rows above the benchmark", () => {
    const report = buildPerformanceReport(
      [
        { platform: "linkedin", campaignId: "1", campaignName: "Expensive", utmCampaign: "exp", creativeId: null, utmContent: null, spend: 1000, impressions: 1, clicks: 1, conversions: 0 },
        { platform: "linkedin", campaignId: "2", campaignName: "Cheap", utmCampaign: "cheap", creativeId: null, utmContent: null, spend: 100, impressions: 1, clicks: 1, conversions: 0 },
      ],
      [
        { contactId: "a", utmCampaign: "exp", utmContent: null, status: "qualified", isSpam: false },
        { contactId: "b", utmCampaign: "cheap", utmContent: null, status: "qualified", isSpam: false },
      ],
    );
    const { container } = render(<CampaignPerformance report={report} showCreatives={false} />);
    const over = [...container.querySelectorAll("tbody tr.tt-row-over")].map((r) => r.textContent);
    expect(over).toHaveLength(1);
    expect(over[0]).toContain("Expensive");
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
