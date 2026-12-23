import { requireUser } from "@/lib/session";
import { notFound } from "next/navigation";
import { JobForm } from "@/components/hr/JobForm";
import { Card } from "@/components/hr/ui";
import { getDb } from "@/db/client";
import { isHr } from "@/lib/hr";
import { campaignOptions } from "@/server/hr/campaign-options";

export const metadata = { title: "New job" };

export default async function NewJobPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  await requireUser();
  if (!isHr()) notFound();
  const { notice } = await searchParams;
  return (
    <div className="hr-grid">
      <div className="c8">
        {notice === "invalid" && <p className="hr-note bad" role="alert">Something in the form isn&apos;t right. Check the title and the length of each answer.</p>}
        <JobForm campaigns={await campaignOptions(getDb())} />
      </div>
      <Card className="c4" icon="link" title="What happens next">
        <div className="hr-rows">
          {[["1", "It goes on the careers site", "Straight away, if the status is Live"], ["2", "You get a link for each platform", "Meta, TikTok, LinkedIn, Google, Indeed, WhatsApp"], ["3", "CVs arrive in Applicants", "Each one shows the ad it came from"]].map(([n, a, b]) => (
            <div key={n} className="hr-rowi"><span className="hr-ic" style={{ background: "#fff" }}>{n}</span><span>{a}<small>{b}</small></span></div>
          ))}
        </div>
      </Card>
    </div>
  );
}
