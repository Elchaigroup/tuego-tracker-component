import { redirect } from "next/navigation";
import { auth, signIn } from "@/auth";
import { env } from "@/lib/env";
import { getT } from "@/lib/i18n";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("Sign in") };
}

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  if (env.authDisabled()) redirect("/");
  const session = await auth();
  if (session?.user?.email && !error) redirect("/");
  const domain = env.allowedEmailDomain();
  const { t } = await getT();
  return (
    <main className="signin">
      <section className="tt-card">
        <h1>TUEGO Tracker</h1>
        <p className="muted">{t("Sign in with your @{domain} Google account. You must be on the reviewer list.", { domain })}</p>
        {error && (
          <p className="banner banner-error">
            {error === "AccessDenied"
              ? t("Access denied. Use an @{domain} account that an admin has added to the reviewer list.", { domain })
              : t("Sign-in failed. Try again.")}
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
              {t("Sign in with Google")}
            </button>
          </form>
        ) : (
          <p className="banner">{t("Google sign-in is not configured: set AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET.")}</p>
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
              {t("Development sign-in (local only)")}
              <input type="email" name="email" required placeholder={t("you@{domain}", { domain })} />
            </label>
            <button className="tt-button tt-button-ghost" type="submit">
              {t("Sign in without Google")}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
