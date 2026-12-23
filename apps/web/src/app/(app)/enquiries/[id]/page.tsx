import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { AuditLog, EnquiryTable, EnquiryReview, NFC_QUALIFICATION, formatDateTime } from "@tuego/ui";
import { enquiries } from "@/db/schema";
import { getDb } from "@/db/client";
import { brandDb } from "@/lib/brand";
import { getT } from "@/lib/i18n";
import { requireUser } from "@/lib/session";
import { getEnquiry } from "@/server/enquiries";
import { listReviewers } from "@/server/reviewers";
import { saveFollowUpAction, saveReviewAction, setEnquiryTestStatusAction } from "../actions";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("Enquiry") };
}

const NOTICES: Record<string, string> = {
  saved: "Review saved.",
  follow_up_saved: "Follow-up saved.",
  unchanged: "Nothing changed.",
  invalid: "Some fields were not valid. Nothing was saved.",
  checklist: "Answer every point of the NFC checklist with Yes or No before marking the enquiry qualified or not qualified. Nothing was saved.",
  test_marked: "Enquiry marked as a test and excluded from reporting.",
  test_restored: "Enquiry restored to reporting.",
  automatic_test: "Automatically detected tests stay excluded from reporting.",
};

export default async function EnquiryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ notice?: string }> }) {
  const [{ id }, { notice }] = await Promise.all([params, searchParams]);
  await requireUser();
  const { db, brandId } = await brandDb();
  const [data, reviewers, { t }] = await Promise.all([getEnquiry(db, id), listReviewers(getDb()), getT()]);
  if (!data) notFound();
  const { enquiry, siblings, audit, campaign, canRestoreTest } = data;
  const [reply] = await db.select({ at: enquiries.repliedAt, by: enquiries.repliedBy }).from(enquiries).where(eq(enquiries.id, enquiry.id)).limit(1);
  return (
    <div className="stack">
      <p>
        <Link href="/enquiries">← {t("All enquiries")}</Link>
      </p>
      {reply?.at && (
        <p className="banner">{t("The mail team emailed this client on {when} ({by}).", { when: formatDateTime(reply.at), by: reply.by ?? "—" })}</p>
      )}
      <EnquiryReview
        enquiry={enquiry}
        reviewers={reviewers.filter((r) => r.active || r.email === enquiry.review.reviewer).map((r) => ({ email: r.email, name: r.name }))}
        action={saveReviewAction}
        followUpAction={saveFollowUpAction}
        testStatusAction={!enquiry.test || canRestoreTest ? setEnquiryTestStatusAction : undefined}
        notice={notice && NOTICES[notice] ? t(NOTICES[notice]) : null}
        campaign={campaign}
        criteria={brandId === "nfc" ? NFC_QUALIFICATION : undefined}
        t={t}
      />
      {siblings.length > 0 && (
        <section className="tt-card">
          <h3 className="tt-h3">{t("Other enquiries from this contact ({n})", { n: siblings.length })}</h3>
          <p className="muted">{t("One contact counts once in the cost per qualified enquiry, however many times they submit.")}</p>
          <EnquiryTable
            enquiries={siblings.map((s) => ({
              id: s.id,
              submittedAt: s.submittedAt,
              fullName: s.fullName,
              company: s.company,
              role: s.role,
              city: s.city,
              companySize: s.companySize,
              workflow: s.workflow,
              details: s.details,
              utmCampaign: s.attribution.utm_campaign ?? null,
              utmContent: s.attribution.utm_content ?? null,
              status: s.review.status,
              reviewer: s.review.reviewer,
              isSpam: s.isSpam,
              repeatContact: s.repeatContact,
              sample: s.sample,
              test: s.test,
            }))}
            getHref={(e) => `/enquiries/${e.id}`}
            renderLink={(href, children) => <Link href={href}>{children}</Link>}
            t={t}
          />
        </section>
      )}
      <AuditLog entries={audit} t={t} />
    </div>
  );
}
