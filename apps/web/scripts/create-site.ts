import { parseArgs } from "node:util";
import { eq } from "drizzle-orm";
import { getDb } from "../src/db/client";
import { sites } from "../src/db/schema";
import { isBrandId } from "../src/lib/brands";
import { randomToken } from "../src/lib/crypto";
import { refreshCompanies } from "../src/server/companies";

// Another brand: add --brand cav (see src/lib/brands.ts). The site's enquiries then land in that brand's data.
// pnpm site:create --slug tuego.ai --name "TUEGO marketing site" --origin https://www.tuego.ai --origin https://tuego.ai
// Prints the public site key to give the marketing site as NEXT_PUBLIC_TRACKER_SITE_KEY. Re-running updates origins.
// Added companies (Settings → "+ Add company") are known only once read from the database.
await refreshCompanies(true);
const { values } = parseArgs({
  options: {
    slug: { type: "string", default: "tuego.ai" },
    name: { type: "string", default: "TUEGO marketing site" },
    origin: { type: "string", multiple: true, default: ["https://www.tuego.ai", "https://tuego.ai"] },
    "rotate-key": { type: "boolean", default: false },
    brand: { type: "string", default: "tuego" },
  },
});

if (!isBrandId(values.brand)) throw new Error(`Unknown brand ${values.brand}`);
const db = getDb(values.brand);
const [existing] = await db.select().from(sites).where(eq(sites.slug, values.slug!)).limit(1);
const siteKey = !existing || values["rotate-key"] ? `tsk_${randomToken(18)}` : existing.siteKey;
await db
  .insert(sites)
  .values({ slug: values.slug!, name: values.name!, siteKey, allowedOrigins: values.origin! })
  .onConflictDoUpdate({ target: sites.slug, set: { name: values.name!, siteKey, allowedOrigins: values.origin!, active: true } });
console.log(`Site ${values.slug} (${values.brand}) ready.\n  NEXT_PUBLIC_TRACKER_SITE_KEY=${siteKey}\n  Allowed origins: ${values.origin!.join(", ")}`);
process.exit(0);
