"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { TopNav, type NavItem } from "@tuego/ui";

/** The framed window's header: brand switcher, pill navigation and the actions passed in (search, sign out, avatar). */
export type NavLabels = Record<"overview" | "enquiries" | "paidAds" | "insights" | "ask" | "dataSources" | "settings" | "recruiting", string>;

export function AppSidebar({ actions, labels, brand, logo, recruiting = false }: { actions?: ReactNode; labels: NavLabels; brand: ReactNode; logo?: ReactNode; recruiting?: boolean }) {
  const path = usePathname();
  const sources: NavItem[] = [
    { href: "/settings#sources", label: labels.dataSources },
    { href: "/settings", label: labels.settings, active: path.startsWith("/settings") },
  ];
  // Recruiting has one view of its own and none of the commercial pages.
  const items: NavItem[] = recruiting ? [{ href: "/recruiting", label: labels.recruiting, active: path.startsWith("/recruiting") }, ...sources] : [
    { href: "/", label: labels.overview, active: path === "/" },
    { href: "/enquiries", label: labels.enquiries, active: path.startsWith("/enquiries") },
    { href: "/ads", label: labels.paidAds, active: path.startsWith("/ads") },
    { href: "/insights", label: labels.insights, active: path.startsWith("/insights") },
    { href: "/ask", label: labels.ask, active: path.startsWith("/ask") },
    ...sources,
  ];
  return (
    <TopNav
      brand={brand}
      logo={logo}
      items={items}
      actions={actions}
      renderLink={(href, children, className) => (
        <Link href={href} className={className}>
          {children}
        </Link>
      )}
    />
  );
}
