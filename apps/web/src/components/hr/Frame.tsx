"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { HeroArt, HrIcon, type HrIconName } from "./ui";

export interface FrameProps {
  className: string;
  /** Left and right ends of the top row. */
  logo: ReactNode;
  actions: ReactNode;
  tabs: { href: string; label: string }[];
  pills: { href: string; label: string; icon: HrIconName; external?: boolean }[];
  stats: { n: string | number; label: string; note: string }[];
  /** Page titles by path. The longest path that the page's address starts with wins; "/" matches only itself. */
  headings: { path: string; kicker: string; title: string }[];
  children: ReactNode;
}

/** The frame of every page, in HR and in marketing: the blue header with title, key figures and tabs, then the page's cards. */
export function Frame({ className, logo, actions, tabs, pills, stats, headings, children }: FrameProps) {
  const path = usePathname();
  const on = (p: string) => path === p || (p !== "/" && path.startsWith(`${p}/`));
  const head = headings.filter((h) => on(h.path)).sort((a, b) => b.path.length - a.path.length)[0] ?? headings[0]!;
  return (
    <div className={`hr ${className}`}>
      <header className="hr-hero">
        <HeroArt />
        <div className="hr-wrap hr-hero-in">
          <div className="hr-top mk-top">
            {logo}
            {actions}
          </div>
          <div className="hr-hero-mid">
            <div>
              <p className="hr-kicker">{head.kicker}</p>
              <h1>{head.title}</h1>
              <div className="hr-pills">
                {pills.map((p) =>
                  p.external ? (
                    <a key={p.label} href={p.href} target="_blank" rel="noreferrer" className="hr-pill">
                      <HrIcon name={p.icon} size={14} /> {p.label}
                    </a>
                  ) : (
                    <Link key={p.label} href={p.href} className="hr-pill">
                      <HrIcon name={p.icon} size={14} /> {p.label}
                    </Link>
                  ),
                )}
              </div>
            </div>
            <dl className="hr-stats">
              {stats.map((s) => (
                <div key={s.label}>
                  <dd>
                    {s.n}
                    <span>{s.note}</span>
                  </dd>
                  <dt>{s.label}</dt>
                </div>
              ))}
            </dl>
          </div>
          <nav className="hr-tabs" aria-label="Main">
            {tabs.map((tab) => (
              <Link key={tab.href} href={tab.href} className={on(tab.href) ? "on" : undefined} aria-current={on(tab.href) ? "page" : undefined}>
                {tab.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      {/* On a tab's own page the header already shows the title, so the page's own heading is hidden. */}
      <main className={`hr-wrap hr-main${tabs.some((tab) => tab.href === path) ? " hr-hide-h1" : ""}`}>{children}</main>
    </div>
  );
}
