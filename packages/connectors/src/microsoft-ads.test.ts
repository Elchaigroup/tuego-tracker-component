import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { createMicrosoftAdsConnector, msStatus, parseCsv, unzipFirst } from "./microsoft-ads";

// A one-file ZIP (deflated), as Microsoft's report download returns.
function zipOf(name: string, text: string): Uint8Array {
  const data = Buffer.from(text, "utf8");
  const packed = deflateRawSync(data);
  const fname = Buffer.from(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
  local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(fname.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10);
  central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(fname.length, 28); central.writeUInt32LE(0, 42);
  const body = Buffer.concat([local, fname, packed]);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + fname.length, 12); end.writeUInt32LE(body.length, 16);
  return new Uint8Array(Buffer.concat([body, central, fname, end]));
}

type Call = { url: string; headers: Record<string, string>; body: Record<string, unknown> };

function mock(handler: (url: string, body: Record<string, unknown>) => unknown) {
  const calls: Call[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string>, body });
    const out = handler(url, body);
    if (out instanceof Uint8Array) return new Response(out as unknown as BodyInit);
    if (out === undefined) return new Response("not found", { status: 404 });
    return new Response(JSON.stringify(out));
  }) as typeof fetch;
  return { impl, calls };
}

const user = (url: string) =>
  url.endsWith("/User/Query") ? { User: { CustomerId: 555 }, CustomerRoles: [{ CustomerId: 555 }] }
  : url.endsWith("/AccountsInfo/Query") ? { AccountsInfo: [{ Id: 188534156, Name: "ELCHAI WORLD FZCO", Number: "G120AES4" }] }
  : undefined;

const config = { clientId: "cid", clientSecret: "secret", developerToken: "dev", pollIntervalMs: 0 };

const msManage = (group: string) => ({ thumbnailUrl: null, links: [{ kind: "manage", url: `https://ui.ads.microsoft.com/campaign/vnext/ads?aid=188534156&cid=555&campaignId=10&adGroupId=${group}` }] });

describe("Microsoft Advertising connector", () => {
  it("lists the accounts the signed-in user can reach", async () => {
    const { impl, calls } = mock(user);
    const ms = createMicrosoftAdsConnector({ ...config, fetch: impl });
    expect(await ms.listAccounts("tok")).toEqual([{ id: "188534156", name: "ELCHAI WORLD FZCO" }]);
    expect(calls[0]!.headers).toMatchObject({ Authorization: "Bearer tok", DeveloperToken: "dev" });
  });

  it("reads campaigns and ads with status and utm tags, sending the customer and account", async () => {
    const { impl, calls } = mock((url, body) => {
      if (url.endsWith("/Campaigns/QueryByAccountId")) {
        return body.CampaignType ? { Campaigns: [] } : {
          Campaigns: [
            { Id: 10, Name: "TUEGO Search UAE", Status: "Active", FinalUrlSuffix: "utm_source=bing&utm_medium=cpc&utm_campaign=tuego-search-uae" },
            { Id: 11, Name: "Old", Status: "Deleted" },
          ],
        };
      }
      if (url.endsWith("/AdGroups/QueryByCampaignId")) return { AdGroups: [{ Id: 20, Status: "Paused", StartDate: { Day: 20, Month: 11, Year: 2026 } }, { Id: 21, Status: "Active", StartDate: { Day: 18, Month: 11, Year: 2026 } }] };
      if (url.endsWith("/Ads/QueryByAdGroupId")) {
        return body.AdGroupId === "20"
          ? { Ads: [{ Id: 30, Type: "ResponsiveSearch", Status: "Active", FinalUrls: ["https://www.tuego.ai/walkthrough?utm_content=rsa-a"], Headlines: [{ Asset: { Text: "Book a TUEGO walkthrough" } }] }] }
          : { Ads: [{ Id: 31, Type: "ResponsiveSearch", Status: "Paused", FinalUrls: ["https://www.tuego.ai/?utm_content=rsa-b"] }, { Id: 32, Status: "Deleted" }] };
      }
      return user(url);
    });
    const ms = createMicrosoftAdsConnector({ ...config, fetch: impl });
    const campaigns = await ms.fetchCampaigns({ accessToken: "tok", accountId: "188534156" });
    expect(campaigns).toEqual([{
      id: "10", name: "TUEGO Search UAE", status: "ACTIVE", utmCampaigns: ["tuego-search-uae"], startedAt: "2026-11-18T00:00:00.000Z",
      creatives: [
        { id: "30", name: "Book a TUEGO walkthrough", utmContent: ["rsa-a"], status: "PAUSED", startedAt: "2026-11-20T00:00:00.000Z", preview: msManage("20") }, // its ad group is paused
        { id: "31", name: "ResponsiveSearch ad", utmContent: ["rsa-b"], status: "PAUSED", startedAt: "2026-11-18T00:00:00.000Z", preview: msManage("21") },
      ],
    }]);
    const campaignCall = calls.find((c) => c.url.endsWith("/Campaigns/QueryByAccountId"))!;
    expect(campaignCall.headers).toMatchObject({ CustomerId: "555", CustomerAccountId: "188534156" });
  });

  it("shows an active ad as paused when its campaign is paused", async () => {
    const { impl } = mock((url, body) => {
      if (url.endsWith("/Campaigns/QueryByAccountId")) return body.CampaignType ? { Campaigns: [] } : { Campaigns: [{ Id: 10, Name: "CAV Rental", Status: "Paused" }] };
      if (url.endsWith("/AdGroups/QueryByCampaignId")) return { AdGroups: [{ Id: 20, Status: "Active" }] };
      if (url.endsWith("/Ads/QueryByAdGroupId")) return { Ads: [{ Id: 30, Type: "ResponsiveAd", Status: "Active", Title: "Bulk GPU rentals made easy" }] };
      return user(url);
    });
    const [campaign] = await createMicrosoftAdsConnector({ ...config, fetch: impl }).fetchCampaigns({ accessToken: "tok", accountId: "188534156" });
    expect(campaign!.status).toBe("PAUSED");
    expect(campaign!.creatives[0]!.status).toBe("PAUSED");
  });

  it("requests a daily ad report, waits for it, and reads the zipped CSV", async () => {
    const csv = [
      '"TimePeriod","CampaignId","CampaignName","AdId","AdTitle","CurrencyCode","Spend","Impressions","Clicks","ConversionsQualified"',
      '"2026-11-20","10","TUEGO Search UAE","30","Book a TUEGO walkthrough","AED","1,234.50","2000","45","2.00"',
      '"2026-11-21","10","TUEGO Search UAE","31","","AED","10.00","100","3","0.00"',
    ].join("\r\n");
    let polls = 0;
    const { impl, calls } = mock((url) => {
      if (url.endsWith("/GenerateReport/Submit")) return { ReportRequestId: "r1" };
      if (url.endsWith("/GenerateReport/Poll")) {
        polls++;
        return { ReportRequestStatus: polls < 2 ? { Status: "Pending" } : { Status: "Success", ReportDownloadUrl: "https://download.example/r1.zip" } };
      }
      if (url === "https://download.example/r1.zip") return zipOf("report.csv", csv);
      return user(url);
    });
    const ms = createMicrosoftAdsConnector({ ...config, fetch: impl });
    const rows = await ms.fetchDailyInsights({ accessToken: "tok", accountId: "188534156" }, { from: "2026-11-20", to: "2026-11-21" });
    expect(rows).toEqual([
      { platform: "microsoft_ads", date: "2026-11-20", campaignId: "10", campaignName: "TUEGO Search UAE", creativeId: "30", creativeName: "Book a TUEGO walkthrough", spend: 1234.5, currency: "AED", impressions: 2000, clicks: 45, outboundClicks: 45, videoViews: 0, conversions: 2 },
      { platform: "microsoft_ads", date: "2026-11-21", campaignId: "10", campaignName: "TUEGO Search UAE", creativeId: "31", creativeName: null, spend: 10, currency: "AED", impressions: 100, clicks: 3, outboundClicks: 3, videoViews: 0, conversions: 0 },
    ]);
    const req = calls.find((c) => c.url.endsWith("/GenerateReport/Submit"))!.body.ReportRequest as Record<string, unknown>;
    expect(req).toMatchObject({
      Type: "AdPerformanceReportRequest", Aggregation: "Daily", Format: "Csv", ExcludeReportHeader: true, ExcludeReportFooter: true,
      Scope: { AccountIds: [188534156] },
      Time: { CustomDateRangeStart: { Day: 20, Month: 11, Year: 2026 }, CustomDateRangeEnd: { Day: 21, Month: 11, Year: 2026 } },
    });
  });

  it("returns no rows when the report has no data, and fails clearly on a failed report", async () => {
    const empty = mock((url) => (url.endsWith("/Submit") ? { ReportRequestId: "r" } : url.endsWith("/Poll") ? { ReportRequestStatus: { Status: "Success", ReportDownloadUrl: null } } : user(url)));
    expect(await createMicrosoftAdsConnector({ ...config, fetch: empty.impl }).fetchDailyInsights({ accessToken: "t", accountId: "188534156" }, { from: "2026-11-20", to: "2026-11-20" })).toEqual([]);
    const failed = mock((url) => (url.endsWith("/Submit") ? { ReportRequestId: "r" } : url.endsWith("/Poll") ? { ReportRequestStatus: { Status: "Error" } } : user(url)));
    await expect(createMicrosoftAdsConnector({ ...config, fetch: failed.impl }).fetchDailyInsights({ accessToken: "t", accountId: "188534156" }, { from: "2026-11-20", to: "2026-11-20" })).rejects.toThrow(/report failed/);
  });

  it("refuses an account the signed-in user cannot reach", async () => {
    const { impl } = mock(user);
    await expect(createMicrosoftAdsConnector({ ...config, fetch: impl }).fetchCampaigns({ accessToken: "t", accountId: "999" })).rejects.toThrow(/not available/);
  });

  it("builds the Microsoft sign-in link with offline access", () => {
    const url = new URL(createMicrosoftAdsConnector(config).authorizationUrl({ redirectUri: "https://x/cb", state: "s" }));
    expect(url.origin + url.pathname).toBe("https://login.microsoftonline.com/common/oauth2/v2.0/authorize");
    expect(url.searchParams.get("scope")).toBe("https://ads.microsoft.com/msads.manage offline_access");
  });

  it("helpers: statuses, CSV quoting, stored ZIP entries", () => {
    expect([msStatus("Active"), msStatus("BudgetPaused"), msStatus("Deleted"), msStatus("Suspended")]).toEqual(["ACTIVE", "PAUSED", "REMOVED", "SUSPENDED"]);
    expect(parseCsv('\uFEFFa,b\r\n"x, ""y""",2\r\n')).toEqual([{ a: 'x, "y"', b: "2" }]);
    expect(unzipFirst(zipOf("f.csv", "a\n1")).toString()).toBe("a\n1");
  });
});
