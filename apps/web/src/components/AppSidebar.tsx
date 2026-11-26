"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { TopNav, type NavItem } from "@tuego/ui";

/** The framed window's header: brand, pill navigation and the actions passed in (search, sign out, avatar). */
export type NavLabels = Record<"overview" | "enquiries" | "paidAds" | "insights" | "ask" | "dataSources" | "settings", string>;

export function AppSidebar({ actions, labels }: { actions?: ReactNode; labels: NavLabels }) {
  const path = usePathname();
  const items: NavItem[] = [
    { href: "/", label: labels.overview, active: path === "/" },
    { href: "/enquiries", label: labels.enquiries, active: path.startsWith("/enquiries") },
    { href: "/ads", label: labels.paidAds, active: path.startsWith("/ads") },
    { href: "/insights", label: labels.insights, active: path.startsWith("/insights") },
    { href: "/ask", label: labels.ask, active: path.startsWith("/ask") },
    { href: "/settings#sources", label: labels.dataSources },
    { href: "/settings", label: labels.settings, active: path.startsWith("/settings") },
  ];
  return (
    <TopNav
      brand={<span>TUEGO</span>}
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
