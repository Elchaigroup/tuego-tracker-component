"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { TopNav, type NavItem } from "@tuego/ui";

/** The framed window's header: brand, pill navigation and the actions passed in (search, sign out, avatar). */
export function AppSidebar({ actions }: { actions?: ReactNode }) {
  const path = usePathname();
  const items: NavItem[] = [
    { href: "/", label: "Overview", active: path === "/" },
    { href: "/enquiries", label: "Enquiries", active: path.startsWith("/enquiries") },
    { href: "/ads", label: "Paid ads", active: path.startsWith("/ads") },
    { href: "/settings#sources", label: "Data sources" },
    { href: "/settings", label: "Settings", active: path.startsWith("/settings") },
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
