import type { ReactNode } from "react";
import { BrandLogo, formatInt, Icon } from "@tuego/ui";
import { signOut } from "@/auth";
import { AutoRefresh } from "@/components/AutoRefresh";
import { BrandSwitch } from "@/components/BrandSwitch";
import { ConnectionAlerts } from "@/components/ConnectionAlerts";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { brandDb } from "@/lib/brand";
import { brands } from "@/lib/brands";
import { env } from "@/lib/env";
import { getT } from "@/lib/i18n";
import type { CurrentUser } from "@/lib/session";
import { connectionAlerts, lastAdSync } from "@/server/connection-alerts";
import { listRecentLeads } from "@/server/enquiries";
import { lastDays } from "@/server/reporting";
import { hrFont } from "./font";
import { Frame } from "./Frame";

/** The marketing tracker's frame: the same look as HR, with the brand switch, search, language and sign-out. */
export async function MarketingShell({ user, children }: { user: CurrentUser; children: ReactNode }) {
  const { locale, t } = await getT();
  const { brand, brandId, db } = await brandDb();
  const [{ counts }, alerts, updatedAt] = await Promise.all([listRecentLeads(db, lastDays(30), "all", 1), connectionAlerts(), lastAdSync(db)]);
  const initials = (user.name ?? user.email).split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
  const now = new Date();
  const hour = Number(now.toLocaleString("en-GB", { timeZone: "Asia/Dubai", hour: "2-digit", hour12: false }));
  const greeting = t(hour < 12 ? "Good morning, {name}" : hour < 17 ? "Good afternoon, {name}" : "Good evening, {name}", { name: brand.name });
  const today = now.toLocaleDateString(locale === "it" ? "it-IT" : "en-GB", { timeZone: "Asia/Dubai", weekday: "long", day: "numeric", month: "long" });
  const note = t("{n}D", { n: 30 });
  return (
    <Frame
      className={`mk ${hrFont.variable}`}
      logo={
        <div className="mk-brand">
          <span className="hr-mark">{brand.logo ? <img className="brand-logo-img" src={brand.logo} alt="" /> : <BrandLogo size={26} />}</span>
          <BrandSwitch current={brandId} brands={brands().map((b) => ({ id: b.id, name: b.name }))} label={t("Switch brand")} addLabel={user.role === "admin" ? t("Add company") : undefined} />
        </div>
      }
      actions={
        <div className="mk-actions">
          <LanguageSwitch locale={locale} label={t("Language")} />
          <form action="/enquiries" method="get" className="search" role="search">
            <Icon name="search" size={16} />
            <input type="search" name="q" placeholder={t("Search enquiries")} aria-label={t("Search enquiries")} />
          </form>
          <div className="who">
            {env.authDisabled() ? (
              <span className="muted">{t("Sign-in off")}</span>
            ) : (
              <form
                action={async () => {
                  "use server";
                  await signOut({ redirectTo: "/signin" });
                }}
              >
                <button type="submit">{t("Sign out")}</button>
              </form>
            )}
            <span className="avatar" title={`${user.email} · ${user.role}`}>{initials}</span>
          </div>
        </div>
      }
      tabs={[
        { href: "/", label: t("Overview") },
        { href: "/enquiries", label: t("Enquiries") },
        { href: "/ads", label: t("Paid ads") },
        ...(brandId === "nfc" ? [{ href: "/sales", label: t("Sales") }] : []),
        { href: "/insights", label: t("Insights") },
        { href: "/ask", label: t("Ask") },
        { href: "/settings", label: t("Settings") },
      ]}
      pills={[
        { href: "/settings#sources", label: t("Data sources"), icon: "link" },
        { href: "/insights", label: t("Insights"), icon: "chart" },
        { href: "/ask", label: t("Ask"), icon: "note" },
      ]}
      stats={[
        { n: formatInt(counts.all), label: t("Enquiries"), note },
        { n: formatInt(counts.qualified), label: t("Qualified|count"), note },
        { n: formatInt(counts.review), label: t("Needs review"), note },
      ]}
      headings={[
        { path: "/", kicker: today, title: greeting },
        { path: "/enquiries", kicker: brand.name, title: t("Enquiries") },
        { path: "/ads", kicker: brand.name, title: t("Paid ads") },
        { path: "/sales", kicker: brand.name, title: t("Sales") },
        { path: "/insights", kicker: brand.name, title: t("Insights") },
        { path: "/ask", kicker: brand.name, title: t("Ask") },
        { path: "/settings", kicker: brand.name, title: t("Settings") },
      ]}
    >
      <AutoRefresh />
      <ConnectionAlerts alerts={alerts} current={brandId} isAdmin={user.role === "admin"} t={t} locale={locale} updatedAt={updatedAt} />
      {children}
    </Frame>
  );
}
