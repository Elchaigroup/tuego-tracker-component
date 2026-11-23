import Link from "next/link";
import { signOut } from "@/auth";
import { env } from "@/lib/env";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="shell">
      <header className="topbar">
        <Link href="/" className="brand">
          TUEGO Tracker
        </Link>
        <nav className="nav">
          <Link href="/">Dashboard</Link>
          <Link href="/enquiries">Enquiries</Link>
          <Link href="/settings">Settings</Link>
        </nav>
        <div className="who">
          <span>
            {user.email} · {user.role}
          </span>
          {env.authDisabled() ? (
            <span title="AUTH_DISABLED=true">Sign-in off</span>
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
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}
