import { drizzle } from "drizzle-orm/postgres-js";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import postgres from "postgres";
import { brandById, DEFAULT_BRAND, type BrandId } from "@/lib/brands";
import * as schema from "./schema";

/** Any Drizzle Postgres database with this schema: postgres-js in the app, PGlite in tests. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const globalForDb = globalThis as unknown as { __tuegoDb?: Db; __brandDbs?: Map<string, Db> };

/**
 * The database for a brand. Each brand's tables live in its own Postgres schema, so the connection's
 * search_path picks the brand and every query stays unqualified. TUEGO (the default) uses `public`;
 * sign-in (reviewers) always uses the default.
 */
export function getDb(brand: BrandId = DEFAULT_BRAND): Db {
  const pgSchema = brandById(brand).schema;
  if (pgSchema === "public") {
    if (globalForDb.__tuegoDb) return globalForDb.__tuegoDb;
    globalForDb.__tuegoDb = connect();
    return globalForDb.__tuegoDb;
  }
  const dbs = (globalForDb.__brandDbs ??= new Map());
  let db = dbs.get(pgSchema);
  if (!db) {
    db = connect(pgSchema);
    dbs.set(pgSchema, db);
  }
  return db;
}

function connect(searchPath?: string): Db {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  // Serverless-friendly: few connections; prepare:false works behind PgBouncer-style poolers (Neon, Supabase).
  const client = postgres(url, {
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    prepare: false,
    // Sent as `options` (-c search_path=…): plain Postgres takes either form, but Neon ignores a bare search_path,
    // which would put every brand's rows in `public`. Neon's pooled address refuses it, so use the direct one.
    ...(searchPath ? { connection: { options: `-c search_path=${searchPath}` } } : {}),
  });
  return drizzle(client, { schema }) as unknown as Db;
}

export { schema };
