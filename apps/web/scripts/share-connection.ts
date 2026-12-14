import { parseArgs } from "node:util";
import { and, eq } from "drizzle-orm";
import { getDb } from "../src/db/client";
import { auditLog, platformConnections } from "../src/db/schema";
import { isBrandId } from "../src/lib/brands";
import { refreshCompanies } from "../src/server/companies";

// Reuse one brand's ad-platform login for another brand, with that brand's own ad account. Useful when the same
// Google or Meta login can see both brands' accounts, so nobody has to sign in again.
//   pnpm --filter @tuego/web exec tsx scripts/share-connection.ts --from tuego --to cav --platform google_ads --account 144-472-3405
// The account must be one the login can see (Settings lists them). Tokens stay encrypted; nothing is printed.
// Added companies (Settings → "+ Add company") are known only once read from the database.
await refreshCompanies(true);
const { values } = parseArgs({
  options: {
    from: { type: "string", default: "tuego" },
    to: { type: "string" },
    platform: { type: "string" },
    account: { type: "string" },
  },
});
const { from, to, platform } = values;
if (!isBrandId(from) || !isBrandId(to) || from === to) throw new Error("--from and --to must be two different brands");
if (platform !== "google_ads" && platform !== "meta" && platform !== "linkedin") throw new Error("--platform must be google_ads, meta or linkedin");
const accountId = values.account?.replace(/[\s-]/g, "").replace(/^act_/, "");

const [source] = await getDb(from).select().from(platformConnections).where(eq(platformConnections.platform, platform)).limit(1);
if (!source?.accessTokenEnc) throw new Error(`${from} has no ${platform} connection to share`);
const account = accountId ? source.availableAccounts?.find((a) => a.id === accountId) : undefined;
if (accountId && !account) throw new Error(`The ${platform} login cannot see account ${accountId}`);

const now = new Date().toISOString();
const row = {
  ...source,
  accountId: account?.id ?? null,
  accountName: account?.name ?? null,
  currency: account?.currency ?? null,
  connectedBy: `${source.connectedBy ?? "unknown"} (shared from ${from})`,
  lastError: null,
  updatedAt: now,
};
const db = getDb(to);
await db.insert(platformConnections).values(row).onConflictDoUpdate({ target: platformConnections.platform, set: row });
await db.insert(auditLog).values({ actor: "share-connection", entity: "connection", entityId: platform, field: "shared_from", fromValue: from, toValue: row.accountId });
const [check] = await db.select({ accountId: platformConnections.accountId }).from(platformConnections).where(and(eq(platformConnections.platform, platform)));
console.log(`${platform} for ${to}: account ${check?.accountId ?? "(choose one in Settings)"}`);
process.exit(0);
