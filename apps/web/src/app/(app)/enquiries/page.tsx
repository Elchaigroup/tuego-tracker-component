import Link from "next/link";
import { EnquiryFilters, EnquiryTable, type EnquiryFilterValues } from "@tuego/ui";
import { commercialBrandDb } from "@/lib/brand";
import { getT } from "@/lib/i18n";
import { listCampaignValues, listEnquiries } from "@/server/enquiries";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("Enquiries") };
}

const KEYS = ["q", "from", "to", "campaign", "status", "followUp", "city", "size", "workflow", "spam", "test"] as const;

export default async function EnquiriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const values: EnquiryFilterValues = Object.fromEntries(KEYS.map((k) => [k, typeof sp[k] === "string" && sp[k] ? sp[k] : undefined]));
  const { db } = await commercialBrandDb();
  const [rows, campaigns, { t }] = await Promise.all([listEnquiries(db, values), listCampaignValues(db), getT()]);
  return (
    <div>
      <h1>{t("Enquiries")}</h1>
      <EnquiryFilters values={values} campaigns={campaigns} action="/enquiries" t={t} />
      <p className="muted">
        {rows.length === 1
          ? t("1 enquiry. Spam is hidden unless you include it.")
          : rows.length === 500
            ? t("{n} enquiries (showing the latest 500). Spam is hidden unless you include it.", { n: rows.length })
            : t("{n} enquiries. Spam is hidden unless you include it.", { n: rows.length })}
      </p>
      <section className="tt-card">
        <EnquiryTable
          enquiries={rows}
          getHref={(e) => `/enquiries/${e.id}`}
          renderLink={(href, children) => <Link href={href}>{children}</Link>}
          t={t}
        />
      </section>
    </div>
  );
}
