import { describe, expect, it } from "vitest";
import { mergeUtm, utmFrom } from "./utm";

describe("utmFrom", () => {
  it("reads tags from landing URLs, URL suffixes and Meta url_tags", () => {
    expect(utmFrom("https://www.tuego.ai/contact/?utm_source=youtube&utm_campaign=tuego_uae_finance&utm_content=design_preview")).toEqual({
      campaign: ["tuego_uae_finance"],
      content: ["design_preview"],
    });
    expect(utmFrom("utm_source=meta&utm_campaign=retarget_hr")).toEqual({ campaign: ["retarget_hr"], content: [] });
  });
  it("skips platform macros, ignores the #fragment, de-duplicates and tolerates URLs without tags", () => {
    expect(utmFrom("https://x.ai/?utm_campaign={campaignid}", "utm_campaign={{campaign.id}}")).toEqual({ campaign: [], content: [] });
    expect(utmFrom("https://www.tuego.ai/walkthrough/#book", null, undefined)).toEqual({ campaign: [], content: [] });
    expect(utmFrom("https://x.ai/?utm_campaign=a#utm_campaign=b", "utm_campaign=a")).toEqual({ campaign: ["a"], content: [] });
    expect(mergeUtm(utmFrom("utm_campaign=a"), utmFrom("utm_campaign=b&utm_content=c"))).toEqual({ campaign: ["a", "b"], content: ["c"] });
  });
});
