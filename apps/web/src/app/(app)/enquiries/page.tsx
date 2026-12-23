import { requireUser } from "@/lib/session";
import Link from "next/link";
import { EnquiryFilters, EnquiryTable, type EnquiryFilterValues, type Translate } from "@tuego/ui";
import { brandDb } from "@/lib/brand";
import { getT } from "@/lib/i18n";
import { pageNumbers } from "@/lib/pages";
import { lastDays } from "@/server/reporting";
import { countEnquiries, listCampaignValues, listEnquiries } from "@/server/enquiries";
import { setEnquiryTestStatusAction } from "./actions";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("Enquiries") };
}

const KEYS = ["q", "from", "to", "campaign", "status", "followUp", "city", "size", "workflow", "spam", "test"] as const;
/** Enquiries shown per page. */
const PAGE_SIZE = 10;

function Pager({ page, pages, href, t }: { page: number; pages: number; href: (p: number) => string; t: Translate }) {
  if (pages <= 1) return null;
  return (
    <nav className="tt-pager" aria-label={t("Pages")}>
      {page > 1 ? (
        <Link href={href(page - 1)} className="tt-pager-link" rel="prev">
          ← {t("Previous")}
        </Link>
      ) : (
        <span className="tt-pager-link" aria-disabled="true">← {t("Previous")}</span>
      )}
      {pageNumbers(page, pages).map((p, i) =>
        p == null ? (
          <span key={`gap-${i}`} className="tt-pager-gap">…</span>
        ) : p === page ? (
          <span key={p} className="tt-pager-link" aria-current="page">{p}</span>
        ) : (
          <Link key={p} href={href(p)} className="tt-pager-link">{p}</Link>
        ),
      )}
      {page < pages ? (
        <Link href={href(page + 1)} className="tt-pager-link" rel="next">
          {t("Next")} →
        </Link>
      ) : (
        <span className="tt-pager-link" aria-disabled="true">{t("Next")} →</span>
      )}
    </nav>
  );
}

export default async function EnquiriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser();
  const sp = await searchParams;
  const values: EnquiryFilterValues = Object.fromEntries(KEYS.map((k) => [k, typeof sp[k] === "string" && sp[k] ? sp[k] : undefined]));
  // Same limits as the date pickers: both dates are today at the latest, the end the start or later.
  const today = lastDays(1).to;
  if (values.from && values.from > today) values.from = today;
  if (values.to && values.to > today) values.to = today;
  if (values.from && values.to && values.to < values.from) values.to = values.from;
  const { db, brandId } = await brandDb();
  if (sp.form === "pilot_application" || sp.form === "buyer_request") {
    if (brandId !== "nfc") {
      const { t } = await getT();
      return <p className="banner">{t("Select NFC in the brand menu to open this enquiry queue.")}</p>;
    }
    values.form = sp.form;
  }
  const [total, campaigns, { t }] = await Promise.all([countEnquiries(db, values), listCampaignValues(db), getT()]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const asked = Number(typeof sp.page === "string" ? sp.page : 1);
  const page = Number.isInteger(asked) ? Math.min(Math.max(asked, 1), pages) : 1;
  const rows = await listEnquiries(db, values, PAGE_SIZE, (page - 1) * PAGE_SIZE);

  // Page links keep the current filters.
  const href = (p: number) => {
    const q = new URLSearchParams(Object.entries(values).filter((e): e is [string, string] => !!e[1]));
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return s ? `/enquiries?${s}` : "/enquiries";
  };
  const here = href(page);
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const removed = typeof sp.removed === "string" && uuid.test(sp.removed) && sp.notice === "test_marked" ? sp.removed : null;
  const restored = typeof sp.restored === "string" && uuid.test(sp.restored) && sp.notice === "test_restored";

  // Remove hides an enquiry as a test message (kept, audited, restorable); Restore brings it back.
  const toggle = (id: string, isTest: boolean, label: string, className: string, title?: string) => (
    <form action={setEnquiryTestStatusAction} className="tt-inline-form">
      <input type="hidden" name="enquiryId" value={id} />
      <input type="hidden" name="isTest" value={String(isTest)} />
      <input type="hidden" name="returnTo" value={here} />
      <button type="submit" className={className} title={title}>
        {label}
      </button>
    </form>
  );
  const first = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const last = (page - 1) * PAGE_SIZE + rows.length;

  return (
    <div>
      <h1>{t("Enquiries")}</h1>
      <EnquiryFilters values={values} campaigns={campaigns} forms={brandId === "nfc" ? ["pilot_application", "buyer_request"] : undefined} action="/enquiries" today={today} t={t} />
      {removed && (
        <p className="banner tt-banner-actions">
          {t("Enquiry removed from the list. It is kept as a test message and no longer counts in reports.")}{" "}
          {toggle(removed, false, t("Undo"), "tt-link-button")}
        </p>
      )}
      {restored && <p className="banner">{t("Enquiry restored to the list and to reporting.")}</p>}
      {sp.notice === "automatic_test" && (
        <p className="banner">{t("This enquiry was classed as a test automatically (a test address or a preview site), so it stays out of the list and reports.")}</p>
      )}
      <p className="muted">
        {total === 1
          ? t("1 enquiry. Spam is hidden unless you include it.")
          : pages > 1
            ? t("{n} enquiries, showing {first}–{last}. Spam is hidden unless you include it.", { n: total, first, last })
            : t("{n} enquiries. Spam is hidden unless you include it.", { n: total })}
      </p>
      <section className="tt-card">
        <EnquiryTable
          enquiries={rows}
          getHref={(e) => `/enquiries/${e.id}`}
          renderLink={(href, children) => <Link href={href}>{children}</Link>}
          renderActions={(e) =>
            e.test
              ? toggle(e.id, false, t("Restore"), "tt-row-button", t("Show this enquiry in the list and count it in reports again."))
              : toggle(e.id, true, t("Remove"), "tt-row-button tt-row-button-danger", t("Hide this enquiry as a test message. It stays in the records and can be restored."))
          }
          t={t}
        />
      </section>
      <Pager page={page} pages={pages} href={href} t={t} />
    </div>
  );
}
