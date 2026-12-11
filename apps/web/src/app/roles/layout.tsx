import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hrFont } from "@/components/hr/font";
import "@/components/hr/hr.css";
import { careersUrl, isHr } from "@/lib/hr";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  // Kept out of search engines until the site has its real address.
  const live = !careersUrl().includes("sslip.io");
  return { title: { absolute: "Careers at Elchai Group" }, description: "Open jobs at Elchai Group. Apply online in a few minutes.", robots: { index: live, follow: live } };
}

/** The public careers site. */
export default function CareersLayout({ children }: { children: React.ReactNode }) {
  if (!isHr()) notFound();
  return <div className={`hr hr-app cr ${hrFont.variable}`}>{children}</div>;
}
