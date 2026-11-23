import NextAuth, { type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { getDb } from "@/db/client";
import { env } from "@/lib/env";
import { authorizeSignIn } from "@/server/reviewers";

// Sign-in: Google accounts on ALLOWED_EMAIL_DOMAIN (elchaigroup.com) that are on the reviewer allowlist.
// Sessions are JWTs; each page re-checks the allowlist, so deactivating someone takes effect at once.

const providers: NextAuthConfig["providers"] = [
  Google({
    authorization: { params: { hd: env.allowedEmailDomain(), prompt: "select_account" } },
  }),
];

// Local development only: sign in as an allowlisted reviewer without Google. Never active in production builds.
if (env.devLogin()) {
  providers.push(
    Credentials({
      id: "dev",
      name: "Development sign-in",
      credentials: { email: { label: "Email", type: "email" } },
      async authorize(creds) {
        const email = String(creds?.email ?? "").toLowerCase();
        const r = await authorizeSignIn(getDb(), email);
        return r ? { id: r.email, email: r.email, name: r.name ?? r.email } : null;
      },
    }),
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  session: { strategy: "jwt", maxAge: 60 * 60 * 12 },
  pages: { signIn: "/signin", error: "/signin" },
  callbacks: {
    async signIn({ account, profile, user }) {
      if (account?.provider === "dev") return Boolean(user?.email);
      if (account?.provider !== "google") return false;
      const email = profile?.email?.toLowerCase();
      if (!email || profile?.email_verified !== true) return false;
      // The hd claim proves a Workspace account on our domain, not a consumer address.
      if ((profile as { hd?: string }).hd?.toLowerCase() !== env.allowedEmailDomain()) return false;
      return Boolean(await authorizeSignIn(getDb(), email, profile?.name));
    },
  },
});
