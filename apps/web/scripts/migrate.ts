import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { BUILT_IN_BRANDS } from "../src/lib/brands";
import { COMPANIES_TABLE_SQL, migrateBrandSchema } from "../src/server/migrate-schema";

// Applies drizzle/*.sql to DATABASE_URL. Run on deploy (see README) or locally with `pnpm db:migrate`.
// TUEGO's tables are in `public`. Every other brand gets the same tables in its own schema (see src/lib/brands.ts),
// with its own migration history in drizzle_<schema>.
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const folder = new URL("../drizzle", import.meta.url).pathname;

const client = postgres(url, { max: 1 });
await migrate(drizzle(client), { migrationsFolder: folder });
await client.end();
console.log("Migrations applied (public).");

for (const brand of BUILT_IN_BRANDS) {
  if (brand.schema === "public") continue;
  await migrateBrandSchema(url, brand.schema, folder);
  console.log(`Migrations applied (${brand.schema}, ${brand.name}).`);
}

// Companies added from the brand menu: their schemas get every new migration too.
if (process.env.TRACKER_INSTANCE !== "hr") {
  const c = postgres(url, { max: 1, onnotice: () => {} });
  await c.unsafe(COMPANIES_TABLE_SQL);
  const added = await c<{ schema: string; name: string }[]>`select schema, name from public.companies order by created_at`;
  await c.end();
  for (const co of added) {
    await migrateBrandSchema(url, co.schema, folder);
    console.log(`Migrations applied (${co.schema}, ${co.name}).`);
  }
}

// The HR tracker's own tables. Never created in the main tracker's database.
if (process.env.TRACKER_INSTANCE === "hr") {
  const hrFolder = new URL("../drizzle-hr", import.meta.url).pathname;
  const c = postgres(url, { max: 1, onnotice: () => {} });
  for (const f of readdirSync(hrFolder).filter((f) => f.endsWith(".sql")).sort()) await c.unsafe(readFileSync(path.join(hrFolder, f), "utf8"));
  await c.end();
  console.log("Migrations applied (HR).");
}
