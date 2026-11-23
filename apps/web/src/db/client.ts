import { drizzle } from "drizzle-orm/postgres-js";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import postgres from "postgres";
import * as schema from "./schema";

/** Any Drizzle Postgres database with this schema: postgres-js in the app, PGlite in tests. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const globalForDb = globalThis as unknown as { __tuegoDb?: Db };

export function getDb(): Db {
  if (globalForDb.__tuegoDb) return globalForDb.__tuegoDb;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  // Serverless-friendly: few connections; prepare:false works behind PgBouncer-style poolers (Neon, Supabase).
  const client = postgres(url, { max: Number(process.env.DATABASE_POOL_MAX ?? 5), prepare: false });
  const db = drizzle(client, { schema }) as unknown as Db;
  globalForDb.__tuegoDb = db;
  return db;
}

export { schema };
