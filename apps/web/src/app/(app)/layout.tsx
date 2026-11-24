import { Icon } from "@tuego/ui";
import { signOut } from "@/auth";
import { AppSidebar } from "@/components/AppSidebar";
import { env } from "@/lib/env";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const initials = (user.name ?? user.email).split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
  return (
    <div className="canvas">
      <div className="frame">
        <AppSidebar
          actions={
            <>
              <form action="/enquiries" method="get" className="search" role="search">
                <Icon name="search" size={16} />
                <input type="search" name="q" placeholder="Search enquiries" aria-label="Search enquiries" />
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
            </>
          }
        />
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
