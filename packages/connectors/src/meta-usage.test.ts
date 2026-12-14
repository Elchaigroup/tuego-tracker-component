import { describe, expect, it } from "vitest";
import { metaUsage, readMetaUsage } from "./meta";

describe("Meta usage headers", () => {
  it("keeps the highest usage Meta reports for an ad account, and its regain time", () => {
    const h = new Headers({
      "x-ad-account-usage": JSON.stringify({ acc_id_util_pct: 41, reset_time_duration: 0 }),
      "x-business-use-case-usage": JSON.stringify({ "1013431500584975": [{ type: "ads_insights", call_count: 82, total_cputime: 30, total_time: 55, estimated_time_to_regain_access: 0 }] }),
      "x-app-usage": JSON.stringify({ call_count: 12, total_cputime: 4, total_time: 9 }),
    });
    readMetaUsage("https://graph.facebook.com/v24.0/act_1013431500584975/insights?level=ad", h, 1000);
    expect(metaUsage("act_1013431500584975")).toEqual({ pct: 82, regainMinutes: 0, at: 1000 });
  });

  it("records Meta's wait when it throttles, and ignores responses without usage or account", () => {
    readMetaUsage("https://graph.facebook.com/v24.0/act_5/campaigns", new Headers({ "x-business-use-case-usage": JSON.stringify({ "5": [{ call_count: 100, estimated_time_to_regain_access: 25 }] }) }), 2000);
    expect(metaUsage("5")).toEqual({ pct: 100, regainMinutes: 25, at: 2000 });
    readMetaUsage("https://graph.facebook.com/v24.0/me/adaccounts", new Headers({ "x-app-usage": "{}" }), 3000);
    readMetaUsage("https://graph.facebook.com/v24.0/act_6/ads", new Headers({ "x-ad-account-usage": "not json" }), 3000);
    expect(metaUsage("6")).toBeNull();
  });
});
