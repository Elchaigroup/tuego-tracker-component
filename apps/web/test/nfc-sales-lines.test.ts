import { expect, it } from "vitest";
import { translatorFor } from "@tuego/ui";
import { salesLineDays } from "@/db/schema";
import { REPLY_SORT_LABELS, salesLines } from "@/server/sales-lines";
import { testBrandDb } from "./helpers";

const origin = { utmSource: "meta", utmMedium: "paid_social", utmCampaign: "nfc_pilot", utmContent: "a1" };

it("adds up each NFC Sales line over the period, with replies by category and the leads' UTMs", async () => {
  const nfc = await testBrandDb("nfc");
  try {
    await nfc.db.insert(salesLineDays).values([
      { date: "2026-12-10", line: 2, lineName: "NFC 2 · Inbound dealer applications", leads: 2, drafts: 2, sent: 1, replies: { interested: 1 }, origins: [{ ...origin, leads: 2 }] },
      { date: "2026-12-11", line: 2, lineName: "NFC 2 · Inbound dealer applications", leads: 3, drafts: 2, sent: 2, replies: { interested: 1, car_to_assess: 1 }, origins: [{ ...origin, leads: 1 }, { ...origin, utmSource: "tiktok", leads: 2 }] },
      { date: "2026-12-11", line: 1, lineName: "NFC 1 · Outbound UAE dealers", leads: 5, drafts: 4, sent: 3, replies: { stop: 1 }, isSample: true },
      { date: "2026-12-12", line: 1, lineName: "NFC 1 · Outbound UAE dealers", leads: 9, drafts: 9, sent: 9 },
    ]);
    const { lines, hasSampleData } = await salesLines(nfc.db, { from: "2026-12-10", to: "2026-12-11" });
    expect(hasSampleData).toBe(true);
    expect(lines.map((l) => l.line)).toEqual([1, 2]);
    expect(lines[0]).toMatchObject({ leads: 5, drafts: 4, sent: 3, replies: { stop: 1 }, repliesTotal: 1, origins: [] });
    expect(lines[1]).toMatchObject({ leads: 5, drafts: 4, sent: 3, replies: { interested: 2, car_to_assess: 1 }, repliesTotal: 3 });
    expect(lines[1]!.origins).toEqual([
      { ...origin, leads: 3 },
      { ...origin, utmSource: "tiktok", leads: 2 },
    ]);
    expect(await salesLines(nfc.db, { from: "2026-12-13", to: "2026-12-14" })).toEqual({ lines: [], hasSampleData: false });
  } finally {
    await nfc.close();
  }
});

it("has Italian for every reply category", () => {
  const t = translatorFor("it");
  for (const label of Object.values(REPLY_SORT_LABELS)) expect(t(label), label).not.toBe(label);
});
