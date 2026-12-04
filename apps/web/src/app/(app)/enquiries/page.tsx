import Link from "next/link";
import { EnquiryFilters, EnquiryTable, type EnquiryFilterValues, type Translate } from "@tuego/ui";
import { brandDb } from "@/lib/brand";
import { getT } from "@/lib/i18n";
import { pageNumbers } from "@/lib/pages";
import { countEnquiries, listCampaignValues, listEnquiries } from "@/server/enquiries";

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
  const sp = await searchParams;
  const values: EnquiryFilterValues = Object.fromEntries(KEYS.map((k) => [k, typeof sp[k] === "string" && sp[k] ? sp[k] : undefined]));
  const { db } = await brandDb();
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
  const first = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const last = (page - 1) * PAGE_SIZE + rows.length;

  return (
    <div>
      <h1>{t("Enquiries")}</h1>
      <EnquiryFilters values={values} campaigns={campaigns} action="/enquiries" t={t} />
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
          t={t}
        />
      </section>
      <Pager page={page} pages={pages} href={href} t={t} />
    </div>
  );
}
