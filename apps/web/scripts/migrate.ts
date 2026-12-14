import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { BRANDS } from "../src/lib/brands";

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

for (const brand of BRANDS) {
  if (brand.schema === "public") continue;
  if (!/^[a-z][a-z0-9_]*$/.test(brand.schema)) throw new Error(`Bad schema name for ${brand.id}`);
  // drizzle-kit writes foreign keys as "public"."table"; point them at the brand's schema instead.
  const dir = mkdtempSync(path.join(tmpdir(), `migrations-${brand.schema}-`));
  cpSync(folder, dir, { recursive: true });
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql"))) {
    const file = path.join(dir, f);
    writeFileSync(file, readFileSync(file, "utf8").replaceAll('"public".', `"${brand.schema}".`));
  }
  const admin = postgres(url, { max: 1 });
  await admin.unsafe(`create schema if not exists "${brand.schema}"`);
  await admin.end();
  const c = postgres(url, { max: 1, connection: { options: `-c search_path=${brand.schema}` } }); // see src/db/client.ts
  await migrate(drizzle(c), { migrationsFolder: dir, migrationsSchema: `drizzle_${brand.schema}` });
  await c.end();
  rmSync(dir, { recursive: true, force: true });
  console.log(`Migrations applied (${brand.schema}, ${brand.name}).`);
}

// The HR tracker's own tables. Never created in the main tracker's database.
if (process.env.TRACKER_INSTANCE === "hr") {
  const hrFolder = new URL("../drizzle-hr", import.meta.url).pathname;
  const c = postgres(url, { max: 1, onnotice: () => {} });
  for (const f of readdirSync(hrFolder).filter((f) => f.endsWith(".sql")).sort()) await c.unsafe(readFileSync(path.join(hrFolder, f), "utf8"));
  await c.end();
  console.log("Migrations applied (HR).");
}
