"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Sidebar, type NavItem } from "@tuego/ui";

export function AppSidebar({ sources, footer }: { sources: { label: string; note?: string }[]; footer?: string }) {
  const path = usePathname();
  const items: NavItem[] = [
    { href: "/", label: "Overview", icon: "overview", active: path === "/" },
    { href: "/enquiries", label: "Enquiries", icon: "enquiries", active: path.startsWith("/enquiries") },
    { href: "/#campaigns", label: "Paid ads", icon: "ads" },
    {
      href: "/settings#sources",
      label: "Data sources",
      icon: "sources",
      children: sources.map((s) => ({ href: "/settings#sources", label: s.label, note: s.note })),
    },
    { href: "/settings", label: "Settings", icon: "settings", active: path.startsWith("/settings") },
  ];
  return (
    <Sidebar
      brand={<span>TUEGO Tracker</span>}
      items={items}
      footer={footer}
      renderLink={(href, children, className) => (
        <Link href={href} className={className}>
          {children}
        </Link>
      )}
    />
  );
}
