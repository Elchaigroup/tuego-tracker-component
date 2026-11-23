import { parseArgs } from "node:util";
import { eq } from "drizzle-orm";
import { getDb } from "../src/db/client";
import { sites } from "../src/db/schema";
import { randomToken } from "../src/lib/crypto";

// pnpm site:create --slug tuego.ai --name "TUEGO marketing site" --origin https://www.tuego.ai --origin https://tuego.ai
// Prints the public site key to give the marketing site as NEXT_PUBLIC_TRACKER_SITE_KEY. Re-running updates origins.
const { values } = parseArgs({
  options: {
    slug: { type: "string", default: "tuego.ai" },
    name: { type: "string", default: "TUEGO marketing site" },
    origin: { type: "string", multiple: true, default: ["https://www.tuego.ai", "https://tuego.ai"] },
    "rotate-key": { type: "boolean", default: false },
  },
});

const db = getDb();
const [existing] = await db.select().from(sites).where(eq(sites.slug, values.slug!)).limit(1);
const siteKey = !existing || values["rotate-key"] ? `tsk_${randomToken(18)}` : existing.siteKey;
await db
  .insert(sites)
  .values({ slug: values.slug!, name: values.name!, siteKey, allowedOrigins: values.origin! })
  .onConflictDoUpdate({ target: sites.slug, set: { name: values.name!, siteKey, allowedOrigins: values.origin!, active: true } });
console.log(`Site ${values.slug} ready.\n  NEXT_PUBLIC_TRACKER_SITE_KEY=${siteKey}\n  Allowed origins: ${values.origin!.join(", ")}`);
process.exit(0);
