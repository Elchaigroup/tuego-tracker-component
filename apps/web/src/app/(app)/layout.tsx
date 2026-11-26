import { Icon } from "@tuego/ui";
import { signOut } from "@/auth";
import { AppSidebar } from "@/components/AppSidebar";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { env } from "@/lib/env";
import { getT } from "@/lib/i18n";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const { locale, t } = await getT();
  const initials = (user.name ?? user.email).split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
  return (
    <div className="canvas">
      <div className="frame">
        <AppSidebar
          labels={{ overview: t("Overview"), enquiries: t("Enquiries"), paidAds: t("Paid ads"), insights: t("Insights"), ask: t("Ask"), dataSources: t("Data sources"), settings: t("Settings") }}
          actions={
            <>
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
                <span className="avatar" title={`${user.email} · ${user.role}`}>
                  {initials}
                </span>
              </div>
            </>
          }
        />
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
