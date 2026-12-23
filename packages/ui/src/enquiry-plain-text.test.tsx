// What a visitor types into a website form reaches the enquiry screens. These tests prove each screen shows it as
// plain text only: escaped in the markup, never a tag, an event handler or a link, and read on screen exactly as typed.
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { formatRequest, type Enquiry, type EnquiryDetails } from "@tuego/core";
import { EnquiryFilters, EnquiryReview, EnquiryTable, LeadQualityList, type EnquiryListItem, type LeadItem } from "./index";

afterEach(cleanup);

const HOSTILE = [
  `<script>window.__xss=1</script>`,
  `<img src=x onerror="window.__xss=1">`,
  `"><svg onload="window.__xss=1">`,
  `'; DROP TABLE enquiries; --`,
  `=HYPERLINK("https://evil.example","click")`,
  `+1+1`,
  `-2+3`,
  `@SUM(1,1)`,
  `_x003D_1+1`,
  `javascript:window.__xss=1`,
] as const;

/** How React escapes text and attribute values in markup. */
const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");

const LINK_ATTRIBUTES = ["href", "src", "action", "formaction", "xlink:href"];

/** Every attribute of every tag in React's markup. React always quotes values with " and escapes " inside them. */
function markupAttributes(markup: string): [string, string][] {
  const out: [string, string][] = [];
  for (const tag of markup.matchAll(/<[a-z][a-z0-9-]*((?:\s+[^\s=>"']+(?:="[^"]*")?)*)\s*\/?>/gi)) {
    for (const attr of (tag[1] ?? "").matchAll(/\s+([^\s=>"']+)(?:="([^"]*)")?/g)) out.push([attr[1] ?? "", attr[2] ?? ""]);
  }
  expect(out.length).toBeGreaterThan(0);
  return out;
}

/**
 * Renders the element in the page and as markup, and checks the value never becomes page code: no element it could
 * create, no event handler, no link made from it, and only its escaped form in the markup.
 * Returns the rendered container and the links it holds.
 */
function renderPlain(element: ReactElement, value: string) {
  const markup = renderToStaticMarkup(element);
  expect(markup).not.toMatch(/<(script|img|svg|iframe|object|embed|style|link|meta|base)\b/i);
  for (const [name, val] of markupAttributes(markup)) {
    expect(name).not.toMatch(/^on/i);
    if (LINK_ATTRIBUTES.includes(name.toLowerCase())) expect(val.trim()).not.toMatch(/^javascript:/i);
  }
  expect(markup).toContain(escapeHtml(value));
  if (escapeHtml(value) !== value) expect(markup).not.toContain(value);

  const { container } = render(element);
  expect(container.querySelectorAll("script, img, svg, iframe, object, embed, style, link, meta, base")).toHaveLength(0);
  const links: string[] = [];
  for (const el of container.querySelectorAll("*")) {
    for (const attr of el.attributes) {
      expect(attr.name, `<${el.tagName.toLowerCase()} ${attr.name}>`).not.toMatch(/^on/i);
      if (LINK_ATTRIBUTES.includes(attr.name.toLowerCase())) {
        expect(attr.value).not.toContain(value);
        expect(attr.value.trim()).not.toMatch(/^javascript:/i);
        if (attr.name === "href") links.push(attr.value);
      }
    }
  }
  return { container, links };
}

const text = (el: Node | null | undefined) => {
  expect(el).toBeTruthy();
  return el?.textContent;
};

/** The <dd> after the <dt> with this label. */
function dd(container: HTMLElement, label: string): Element | null {
  const dt = [...container.querySelectorAll("dt")].find((d) => d.textContent === label);
  const next = dt?.nextElementSibling;
  return next?.tagName === "DD" ? next : null;
}

const detailsOf = (v: string): Record<"gpu" | "pilot" | "buyer", { details: EnquiryDetails; line: string }> => ({
  gpu: {
    details: { org_type: "company", gpu: v, gpu_count: 2, duration: v, start: "2027-01", notes: v },
    line: `2 × ${v} · ${v} · from 2027-01`,
  },
  pilot: {
    details: { kind: "pilot_application", licence_emirate: v, cars_in_stock: 12, test_car: v },
    line: `${v} · 12 cars · ${v}`,
  },
  buyer: {
    details: {
      kind: "buyer_request",
      make_and_model: v,
      model_year_from: 2020,
      model_year_to: 2023,
      maximum_mileage_km: 40000,
      spec_region: v,
      budget_amount: 500000,
      budget_currency: v,
      delivery_country: v,
    },
    line: `${v} · 2020–2023 · ≤ 40,000 km · ${v} · ${v} 500,000 · → ${v}`,
  },
});

function hostileEnquiry(v: string, details: EnquiryDetails): Enquiry {
  return {
    id: "a5c1f0de-0000-4000-8000-000000000001",
    submissionId: v,
    contactId: "c1",
    submittedAt: "2026-12-22T08:00:00Z",
    receivedAt: "2026-12-22T08:00:00Z",
    site: v,
    form: "pilot_application",
    fullName: v,
    workEmail: v,
    company: v,
    role: v,
    city: null,
    companySize: null,
    workflow: null,
    details,
    improve: v,
    phone: v,
    attribution: {
      utm_source: v,
      utm_medium: v,
      utm_campaign: v,
      utm_content: v,
      utm_term: v,
      li_fat_id: v,
      gclid: v,
      fbclid: v,
      msclkid: v,
      referrer: v,
      landing_url: v,
    },
    consentAnalytics: true,
    consentMarketing: false,
    isSpam: false,
    repeatContact: true,
    test: true,
    origin: v,
    review: { status: "new", reviewer: null, reason: v, salesConversationHeld: false, agreedNextStep: v, decisionRole: "unknown", workflowFit: "unknown" },
    followUp: { state: "contacted", note: v, contactedAt: "2026-12-22T09:00:00Z", contactedBy: v, completedAt: null, completedBy: null },
  };
}

describe.each(HOSTILE)("form text %s", (v) => {
  it("reads unchanged in the one-line request summary", () => {
    for (const { details, line } of Object.values(detailsOf(v))) expect(formatRequest(details)).toBe(line);
  });

  describe.each(Object.entries(detailsOf(v)))("on a %s enquiry", (_kind, { details, line }) => {
    it("shows as plain text on the enquiry review screen, with no link", () => {
      const e = hostileEnquiry(v, details);
      const { container, links } = renderPlain(<EnquiryReview enquiry={e} reviewers={[]} campaign={{ name: v, status: "ACTIVE" }} />, v);
      expect(links).toEqual([]);
      expect(text(container.querySelector("h2"))).toBe(v);
      expect(text(container.querySelector(".tt-card-head .tt-sub"))).toBe(`${v} · ${v}`);
      expect(text(dd(container, "Work email"))).toBe(v);
      expect(text(dd(container, "Phone"))).toBe(v);
      const request = [...container.querySelectorAll("dt")].find((d) => ["GPU request", "Dealer application", "Buyer request"].includes(d.textContent ?? ""));
      expect(text(request?.nextElementSibling)).toBe(line);
      if (!("kind" in details)) expect(text(dd(container, "Notes"))).toBe(v);
      expect(text(dd(container, "What they want to improve"))).toBe(v);
      const campaign = dd(container, "Campaign");
      expect(text(campaign?.querySelector("strong"))).toBe(v);
      expect(text(campaign)).toMatch(new RegExp(`${escapeRegExp(`${v} / ${v} · ${v}/${v}`)}$`));
      expect(container.textContent).toContain(`Test record from ${v}: not counted in reporting`);
      expect(text(dd(container, "Contacted"))).toMatch(new RegExp(`by ${escapeRegExp(v)}$`));
      for (const name of ["followUpNote", "reason", "agreedNextStep"]) {
        expect(container.querySelector<HTMLTextAreaElement>(`textarea[name="${name}"]`)?.value).toBe(v);
      }
    });

    it("shows as plain text in the enquiry list, linked only by the record's id", () => {
      const row: EnquiryListItem = {
        id: "a5c1f0de-0000-4000-8000-000000000001",
        submittedAt: "2026-12-22T08:00:00Z",
        fullName: v,
        company: v,
        role: v,
        city: null,
        companySize: null,
        workflow: null,
        details,
        utmCampaign: v,
        utmContent: v,
        status: "new",
        reviewer: v,
        isSpam: false,
        repeatContact: false,
      };
      const matched: EnquiryListItem = { ...row, id: "a5c1f0de-0000-4000-8000-000000000002", campaign: { name: v, status: "PAUSED" } };
      const { container, links } = renderPlain(<EnquiryTable enquiries={[row, matched]} getHref={(e) => `/enquiries/${e.id}`} />, v);
      expect(links).toEqual(["/enquiries/a5c1f0de-0000-4000-8000-000000000001", "/enquiries/a5c1f0de-0000-4000-8000-000000000002"]);
      const rows = container.querySelectorAll("tbody tr");
      expect(rows).toHaveLength(2);
      for (const tr of rows) {
        const cells = tr.querySelectorAll("td");
        expect(text(cells[1]?.querySelector("a strong"))).toBe(v);
        expect(text(cells[1]?.querySelector(".tt-sub"))).toBe(`${v} · ${v}`);
        expect(text(cells[2]?.childNodes[0])).toBe(line);
        expect(text(cells[cells.length - 1])).toBe(v);
      }
      const [plainCampaign, matchedCampaign] = [...rows].map((tr) => tr.querySelectorAll("td")[3]);
      expect(text(plainCampaign?.childNodes[0])).toBe(v);
      expect(text(plainCampaign?.querySelector(".tt-sub"))).toBe(v);
      expect(text(matchedCampaign?.childNodes[0])).toBe(v);
      expect(text(matchedCampaign?.querySelector(".tt-sub"))).toBe(`${v} / ${v}`);
    });

    it("shows as plain text in the Overview lead list, linked only by the record's id", () => {
      const lead: LeadItem = {
        id: "a5c1f0de-0000-4000-8000-000000000003",
        submittedAt: "2026-12-22T08:00:00Z",
        fullName: v,
        company: v,
        role: v,
        workEmail: v,
        city: null,
        companySize: null,
        workflow: null,
        details,
        improve: v,
        utmSource: v,
        utmCampaign: v,
        utmContent: v,
        status: "qualified",
        reviewer: v,
        reason: v,
        agreedNextStep: v,
        repeatContact: false,
        campaign: { name: v, status: "ACTIVE" },
      };
      const { container, links } = renderPlain(
        <LeadQualityList tabs={[{ key: "all", label: "All", href: "/?leads=all", active: true }]} leads={[lead]} reviewHref={(l) => `/enquiries/${l.id}`} allHref="/enquiries" />,
        v,
      );
      expect(links).toEqual(["/?leads=all", "/enquiries", "/enquiries/a5c1f0de-0000-4000-8000-000000000003"]);
      const summary = container.querySelector("summary");
      expect(text(summary?.querySelector("strong"))).toBe(v);
      expect(text(summary?.querySelector(".tt-ellipsis"))).toBe(v);
      expect(text(summary?.querySelector(".tt-src"))).toBe(v);
      expect(text(dd(container, "Contact"))).toBe(`${v} · ${v}`);
      const request = [...container.querySelectorAll("dt")].find((d) => ["GPU request", "Dealer application", "Buyer request"].includes(d.textContent ?? ""));
      expect(text(request?.nextElementSibling)).toBe(line);
      if (!("kind" in details)) expect(text(dd(container, "Notes"))).toBe(v);
      expect(text(dd(container, "Campaign"))).toMatch(new RegExp(`^${escapeRegExp(v)} .*${escapeRegExp(`${v} / ${v}`)}$`));
      for (const label of ["Wants to improve", "Reviewer", "Reason", "Next step"]) expect(text(dd(container, label))).toBe(v);
    });
  });

  it("shows as plain text in the enquiry search and campaign filter, with no link", () => {
    const { container, links } = renderPlain(<EnquiryFilters values={{ q: v, campaign: v }} campaigns={[v]} action="/enquiries" />, v);
    expect(links).toEqual(["/enquiries"]);
    expect(container.querySelector<HTMLInputElement>('input[name="q"]')?.value).toBe(v);
    const option = [...container.querySelectorAll<HTMLOptionElement>('select[name="campaign"] option')].find((o) => o.value === v);
    expect(option?.textContent).toBe(v);
    expect(option?.selected).toBe(true);
  });
});

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
