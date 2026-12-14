import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

/** The added companies (server/companies.ts). Also created by scripts/migrate.ts at each deploy. */
export const COMPANIES_TABLE_SQL = `
  create table if not exists public.companies (
    id text primary key,
    name text not null,
    schema text not null unique,
    logo bytea,
    logo_type text,
    about text not null default '',
    website text not null default '',
    ga4_property_id text not null default '',
    morning_analysis boolean not null default false,
    created_by text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  )`;

/** The tracker's migrations (apps/web/drizzle): next to the scripts, and the app's working folder when it runs. */
export function migrationsFolder(): string {
  const here = path.join(process.cwd(), "drizzle");
  return existsSync(here) ? here : path.join(process.cwd(), "apps/web/drizzle");
}

/**
 * Gives a brand's schema every tracker table: the same migrations as `public`, with their own history in
 * drizzle_<schema>. Safe to run again: applied migrations are skipped.
 */
export async function migrateBrandSchema(url: string, schema: string, folder = migrationsFolder()): Promise<void> {
  if (!/^[a-z][a-z0-9_]*$/.test(schema) || schema === "public") throw new Error(`Bad schema name ${schema}`);
  // drizzle-kit writes foreign keys as "public"."table"; point them at the brand's schema instead.
  const dir = mkdtempSync(path.join(tmpdir(), `migrations-${schema}-`));
  try {
    cpSync(folder, dir, { recursive: true });
    for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql"))) {
      const file = path.join(dir, f);
      writeFileSync(file, readFileSync(file, "utf8").replaceAll('"public".', `"${schema}".`));
    }
    const admin = postgres(url, { max: 1, onnotice: () => {} });
    await admin.unsafe(`create schema if not exists "${schema}"`);
    await admin.end();
    const c = postgres(url, { max: 1, onnotice: () => {}, connection: { options: `-c search_path=${schema}` } }); // see src/db/client.ts
    try {
      await migrate(drizzle(c), { migrationsFolder: dir, migrationsSchema: `drizzle_${schema}` });
    } finally {
      await c.end();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
