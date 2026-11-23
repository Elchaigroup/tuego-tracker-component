import { redirect } from "next/navigation";
import { auth, signIn } from "@/auth";
import { env } from "@/lib/env";

export const metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  if (env.authDisabled()) redirect("/");
  const session = await auth();
  if (session?.user?.email && !error) redirect("/");
  const domain = env.allowedEmailDomain();
  return (
    <main className="signin">
      <section className="tt-card">
        <h1>TUEGO Tracker</h1>
        <p className="muted">Sign in with your @{domain} Google account. You must be on the reviewer list.</p>
        {error && (
          <p className="banner banner-error">
            {error === "AccessDenied"
              ? `Access denied. Use an @${domain} account that an admin has added to the reviewer list.`
              : "Sign-in failed. Try again."}
          </p>
        )}
        {env.googleAuthConfigured() ? (
          <form
            action={async () => {
              "use server";
              await signIn("google", { redirectTo: "/" });
            }}
          >
            <button className="tt-button" type="submit">
              Sign in with Google
            </button>
          </form>
        ) : (
          <p className="banner">Google sign-in is not configured: set AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET.</p>
        )}
        {env.devLogin() && (
          <form
            style={{ marginTop: 16 }}
            className="tt-form"
            action={async (fd: FormData) => {
              "use server";
              await signIn("dev", { email: String(fd.get("email") ?? ""), redirectTo: "/" });
            }}
          >
            <label>
              Development sign-in (local only)
              <input type="email" name="email" required placeholder={`you@${domain}`} />
            </label>
            <button className="tt-button tt-button-ghost" type="submit">
              Sign in without Google
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
