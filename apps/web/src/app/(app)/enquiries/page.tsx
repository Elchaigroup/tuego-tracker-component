import Link from "next/link";
import { EnquiryFilters, EnquiryTable, type EnquiryFilterValues } from "@tuego/ui";
import { getDb } from "@/db/client";
import { listCampaignValues, listEnquiries } from "@/server/enquiries";

export const metadata = { title: "Enquiries" };

const KEYS = ["q", "from", "to", "campaign", "status", "city", "size", "workflow", "spam", "test"] as const;

export default async function EnquiriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const values: EnquiryFilterValues = Object.fromEntries(KEYS.map((k) => [k, typeof sp[k] === "string" && sp[k] ? sp[k] : undefined]));
  const db = getDb();
  const [rows, campaigns] = await Promise.all([listEnquiries(db, values), listCampaignValues(db)]);
  return (
    <div>
      <h1>Enquiries</h1>
      <EnquiryFilters values={values} campaigns={campaigns} action="/enquiries" />
      <p className="muted">
        {rows.length} enquir{rows.length === 1 ? "y" : "ies"}
        {rows.length === 500 ? " (showing the latest 500)" : ""}. Spam is hidden unless you include it.
      </p>
      <section className="tt-card">
        <EnquiryTable
          enquiries={rows}
          getHref={(e) => `/enquiries/${e.id}`}
          renderLink={(href, children) => <Link href={href}>{children}</Link>}
        />
      </section>
    </div>
  );
}
