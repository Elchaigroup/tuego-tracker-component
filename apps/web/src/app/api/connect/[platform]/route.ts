import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { PLATFORMS, type Platform } from "@tuego/core";
import { randomToken } from "@/lib/crypto";
import { env, redirectUri } from "@/lib/env";
import { currentUser } from "@/lib/session";
import { connectorFromEnv } from "@/server/connections";

// Starts the OAuth flow for an ad platform. Admins only.
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ platform: string }> }) {
  const { platform } = await params;
  const user = await currentUser();
  if (!user) return NextResponse.redirect(`${env.appUrl()}/signin`);
  if (user.role !== "admin") return NextResponse.redirect(`${env.appUrl()}/settings?error=admin_only`);
  if (!(PLATFORMS as readonly string[]).includes(platform)) return new NextResponse("Unknown platform", { status: 404 });
  const p = platform as Platform;
  if (!env.platformEnabled(p)) return NextResponse.redirect(`${env.appUrl()}/settings?error=${p}_disabled`);
  const connector = connectorFromEnv(p);
  if (!connector) return NextResponse.redirect(`${env.appUrl()}/settings?error=${p}_not_configured`);

  const state = randomToken();
  (await cookies()).set("tt_oauth_state", `${p}:${state}`, {
    httpOnly: true,
    secure: env.appUrl().startsWith("https://"),
    sameSite: "lax",
    path: "/api/connect",
    maxAge: 600,
  });
  return NextResponse.redirect(connector.authorizationUrl({ redirectUri: redirectUri(p), state }));
}
