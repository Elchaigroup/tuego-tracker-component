import { Icon } from "@tuego/ui";
import { signOut } from "@/auth";
import { AppSidebar } from "@/components/AppSidebar";
import { env } from "@/lib/env";
import { requireUser } from "@/lib/session";
import { connectorFromEnv } from "@/server/connections";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const note = (configured: boolean, enabled = true) => (!enabled ? "off" : configured ? undefined : "setup");
  const sources = [
    { label: "LinkedIn Ads", note: note(Boolean(connectorFromEnv("linkedin")), env.platformEnabled("linkedin")) },
    { label: "Google Ads", note: note(Boolean(connectorFromEnv("google_ads")), env.platformEnabled("google_ads")) },
    { label: "Google Analytics", note: note(Boolean(env.ga4PropertyId() && env.ga4ServiceAccountKey()), env.ga4Enabled()) },
    { label: "Meta Ads", note: note(Boolean(connectorFromEnv("meta")), env.platformEnabled("meta")) },
  ];
  const initials = (user.name ?? user.email).split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
  return (
    <div className="canvas">
      <div className="frame">
        <AppSidebar sources={sources} footer="Elchai Group · internal" />
        <div className="main">
          <header className="topbar">
            <form action="/enquiries" method="get" className="search" role="search">
              <Icon name="search" />
              <input type="search" name="q" placeholder="Search enquiries by name, company or email" aria-label="Search enquiries" />
            </form>
            <div className="who">
              {env.authDisabled() ? (
                <span className="muted">Sign-in off</span>
              ) : (
                <form
                  action={async () => {
                    "use server";
                    await signOut({ redirectTo: "/signin" });
                  }}
                >
                  <button type="submit">Sign out</button>
                </form>
              )}
              <span className="avatar" title={`${user.email} · ${user.role}`}>
                {initials}
              </span>
            </div>
          </header>
          <main className="content">{children}</main>
        </div>
      </div>
    </div>
  );
}
