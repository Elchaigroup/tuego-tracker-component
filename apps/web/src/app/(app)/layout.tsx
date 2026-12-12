import { requireUser } from "@/lib/session";
import { getDb } from "@/db/client";
import { MarketingShell } from "@/components/hr/MarketingShell";
import { HrShell } from "@/components/hr/HrShell";
import { hrFont } from "@/components/hr/font";
import "@/components/hr/hr.css";
import { careersUrl, isHr } from "@/lib/hr";
import { listOpenJobs } from "@/server/hr/jobs";
import { dailyCounts, lastDubaiDays, statusCounts } from "@/server/hr/results";
import { hrApplicants } from "@/db/hr-schema";
import { ConnectionAlerts } from "@/components/ConnectionAlerts";
import { DEFAULT_BRAND } from "@/lib/brands";
import { englishT } from "@tuego/ui";
import { connectionAlerts } from "@/server/connection-alerts";

export const dynamic = "force-dynamic";

async function HrLayout({ children }: { children: React.ReactNode }) {
  const db = getDb();
  const [open, counts, week, alerts] = await Promise.all([listOpenJobs(db), statusCounts(db), dailyCounts(db, hrApplicants, lastDubaiDays(7)), connectionAlerts()]);
  const now = new Date();
  const hour = Number(now.toLocaleString("en-GB", { timeZone: "Asia/Dubai", hour: "2-digit", hour12: false }));
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return (
    <HrShell
      fontClass={hrFont.variable}
      greeting={`Good ${hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"}, Elchai`}
      today={now.toLocaleDateString("en-GB", { timeZone: "Asia/Dubai", weekday: "long", day: "numeric", month: "long" })}
      careers={`${careersUrl()}/roles`}
      stats={[
        { n: open.length, label: "Live jobs", note: "now" },
        { n: total, label: "Applicants", note: `+${week.reduce((a, b) => a + b, 0)} this week` },
        { n: counts.hired, label: "Hired", note: "all time" },
      ]}
    >
      <ConnectionAlerts alerts={alerts} current={DEFAULT_BRAND} isAdmin hr t={englishT} locale="en" />
      {children}
    </HrShell>
  );
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  if (isHr()) return <HrLayout>{children}</HrLayout>;
  return <MarketingShell user={user}>{children}</MarketingShell>;
}
