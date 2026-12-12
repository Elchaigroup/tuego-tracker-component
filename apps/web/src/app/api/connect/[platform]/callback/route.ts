import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { PLATFORMS, type Platform } from "@tuego/core";
import { getDb } from "@/db/client";
import { isBrandId } from "@/lib/brands";
import { refreshCompanies } from "@/server/companies";
import { env, redirectUri } from "@/lib/env";
import { currentUser } from "@/lib/session";
import { connectorFromEnv, saveConnection } from "@/server/connections";

// OAuth redirect URI: {APP_URL}/api/connect/{linkedin|google_ads|meta|microsoft_ads|tiktok}/callback
export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ platform: string }> }) {
  const { platform } = await params;
  const back = (q: string) => NextResponse.redirect(`${env.appUrl()}/settings?${q}`);
  const user = await currentUser();
  if (!user || user.role !== "admin") return back("error=admin_only");
  if (!(PLATFORMS as readonly string[]).includes(platform)) return back("error=unknown_platform");
  const p = platform as Platform;

  const url = new URL(req.url);
  const jar = await cookies();
  await refreshCompanies();
  const [brand, ...rest] = (jar.get("tt_oauth_state")?.value ?? "").split(":");
  jar.delete({ name: "tt_oauth_state", path: "/api/connect" });
  if (!isBrandId(brand) || rest.join(":") !== `${p}:${url.searchParams.get("state")}`) return back(`error=${p}_state_mismatch`);
  if (url.searchParams.get("error")) return back(`error=${p}_denied`);
  // TikTok names the code auth_code; every other platform calls it code.
  const code = url.searchParams.get("code") ?? url.searchParams.get("auth_code");
  const connector = connectorFromEnv(p);
  if (!code || !connector) return back(`error=${p}_no_code`);

  try {
    const tokens = await connector.exchangeCode({ code, redirectUri: redirectUri(p) });
    const accounts = await connector.listAccounts(tokens.accessToken);
    await saveConnection(getDb(brand), p, tokens, accounts, user.email, brand);
    return back(`connected=${p}`);
  } catch (err) {
    console.error(`OAuth callback failed for ${p}`, err);
    return back(`error=${p}_exchange_failed`);
  }
}
