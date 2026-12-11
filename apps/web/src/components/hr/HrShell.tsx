import Link from "next/link";
import type { ReactNode } from "react";
import { BrandLogo } from "@tuego/ui";
import { Frame, type FrameProps } from "./Frame";
import { HrIcon } from "./ui";

const TABS = [
  { href: "/", label: "Overview" },
  { href: "/jobs", label: "Jobs" },
  { href: "/applicants", label: "Applicants" },
  { href: "/results", label: "Results" },
  { href: "/ads", label: "Ads" },
  { href: "/settings", label: "Settings" },
];

/** The HR portal's frame. */
export function HrShell({ children, greeting, today, stats, careers, fontClass }: { children: ReactNode; greeting: string; today: string; stats: FrameProps["stats"]; careers: string; fontClass: string }) {
  return (
    <Frame
      className={`hr-app ${fontClass}`}
      logo={
        <Link href="/" className="mk-brand" aria-label="TUEGO HR, home">
          <span className="hr-mark"><BrandLogo size={26} /></span>
          TUEGO HR
        </Link>
      }
      actions={
        <div className="hr-top-actions">
          <Link href="/settings" aria-label="Settings" className="hr-round"><HrIcon name="gear" /></Link>
          <Link href="/results" aria-label="Results" className="hr-round"><HrIcon name="chart" /></Link>
        </div>
      }
      tabs={TABS}
      pills={[
        { href: "/jobs/new", label: "Post a job", icon: "plus" },
        { href: "/applicants", label: "Applicants", icon: "users" },
        { href: careers, label: "Careers site", icon: "globe", external: true },
      ]}
      stats={stats}
      headings={[
        { path: "/", kicker: today, title: greeting },
        { path: "/jobs", kicker: "Post jobs to the careers site", title: "Jobs" },
        { path: "/jobs/closed", kicker: "Jobs", title: "Closed jobs" },
        { path: "/jobs/new", kicker: "Jobs", title: "New job" },
        { path: "/applicants", kicker: "Everyone who applied", title: "Applicants" },
        { path: "/results", kicker: "What each ad brought in", title: "Results" },
        { path: "/ads", kicker: "From your ad accounts", title: "Ads" },
        { path: "/settings", kicker: "Ad accounts and data", title: "Settings" },
      ]}
    >
      {children}
    </Frame>
  );
}
