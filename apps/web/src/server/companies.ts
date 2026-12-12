import { sql } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import { BUILT_IN_BRANDS, brands, setAddedCompanies, type Brand } from "@/lib/brands";
import { isHr } from "@/lib/hr";
import { COMPANIES_TABLE_SQL, migrateBrandSchema } from "./migrate-schema";

// Companies added from the brand menu ("+ Add company"). Each gets its own schema with every tracker table,
// so its Overview, Enquiries, Paid ads, Insights, Ask and Settings work like the built-in brands'.
// The list lives in public.companies and is read again every few seconds.

export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
// Under Next.js's 1 MB limit for a form sent to a server action, with room for the other fields.
export const LOGO_MAX_BYTES = 800_000;

const TABLE = sql.raw(COMPANIES_TABLE_SQL);

type Row = {
  id: string;
  name: string;
  schema: string;
  has_logo: boolean;
  about: string;
  website: string;
  ga4_property_id: string;
  morning_analysis: boolean;
  updated_at: string | Date;
};

export function toBrand(r: Row): Brand {
  return {
    id: r.id,
    name: r.name,
    short: r.id,
    schema: r.schema,
    envPrefix: `${r.id.toUpperCase()}_`,
    about: r.about || r.name,
    website: r.website || `the ${r.name} website forms`,
    logo: r.has_logo ? `/api/companies/${r.id}/logo?v=${new Date(r.updated_at).getTime()}` : null,
    morningAnalysis: r.morning_analysis,
    settings: { GA4_PROPERTY_ID: r.ga4_property_id },
    added: true,
  };
}

/** Rows of a raw query: postgres-js returns them as an array, PGlite (tests) under `rows`. */
async function query<T>(db: Db, q: ReturnType<typeof sql>): Promise<T[]> {
  const r = (await db.execute(q)) as unknown as T[] | { rows: T[] };
  return Array.isArray(r) ? r : r.rows;
}

const state = globalThis as unknown as { __companiesReadAt?: number; __companiesTable?: boolean };

async function ensureTable(db: Db) {
  if (state.__companiesTable) return;
  await db.execute(TABLE);
  state.__companiesTable = true;
}

/** Reads the added companies into the brand list, at most every 5 s unless forced. The HR tracker has none. */
export async function refreshCompanies(force = false): Promise<void> {
  if (isHr() || !process.env.DATABASE_URL) return;
  if (!force && Date.now() - (state.__companiesReadAt ?? 0) < 5_000) return;
  try {
    const db = getDb();
    await ensureTable(db);
    const rows = await query<Row>(db, sql`
      select id, name, schema, logo is not null as has_logo, about, website, ga4_property_id, morning_analysis, updated_at
      from public.companies order by created_at`);
    setAddedCompanies(rows.map(toBrand));
    state.__companiesReadAt = Date.now();
  } catch (e) {
    // Keep the last list: the built-in brands and every page still work.
    console.error("Reading the added companies failed:", (e as Error).message);
  }
}

/** A company's id from its name: lower case letters, digits and _, unique among every brand. */
export function companyId(name: string, taken: readonly string[]): string {
  const base =
    name
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 30)
      .replace(/^(?=[0-9])/, "c_") || "company";
  const reserved = new Set([...taken, "public", "hr", "new"]);
  let id = base;
  for (let n = 2; reserved.has(id); n++) id = `${base}_${n}`;
  return id;
}

export type Logo = { bytes: Buffer; type: (typeof LOGO_TYPES)[number] };

/** An uploaded logo, recognised by its first bytes (PNG, JPEG or WebP; not SVG, which can carry script). */
export function readLogo(bytes: Buffer): Logo | "too_big" | "not_an_image" {
  if (bytes.length > LOGO_MAX_BYTES) return "too_big";
  const head = bytes.subarray(0, 12);
  if (head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { bytes, type: "image/png" };
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return { bytes, type: "image/jpeg" };
  if (head.subarray(0, 4).toString("latin1") === "RIFF" && head.subarray(8, 12).toString("latin1") === "WEBP") return { bytes, type: "image/webp" };
  return "not_an_image";
}

/** Adds a company, gives it its own tables and returns its id. Its settings start empty, to fill in Settings. */
export async function addCompany(name: string, logo: Logo | null, by: string): Promise<string> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const db = getDb();
  await ensureTable(db);
  await refreshCompanies(true);
  const id = companyId(name, brands().map((b) => b.id));
  const schema = `co_${id}`;
  // Tables first: a company is listed only once its pages can open.
  await migrateBrandSchema(url, schema);
  await db.execute(sql`
    insert into public.companies (id, name, schema, logo, logo_type, created_by)
    values (${id}, ${name}, ${schema}, ${logo?.bytes ?? null}, ${logo?.type ?? null}, ${by})`);
  await refreshCompanies(true);
  return id;
}

export type CompanySettings = { name: string; about: string; website: string; ga4PropertyId: string; morningAnalysis: boolean };

/** Saves an added company's settings; a new logo replaces the old one. */
export async function updateCompany(id: string, s: CompanySettings, logo: Logo | null): Promise<void> {
  const db = getDb();
  await db.execute(sql`
    update public.companies set name = ${s.name}, about = ${s.about}, website = ${s.website},
      ga4_property_id = ${s.ga4PropertyId}, morning_analysis = ${s.morningAnalysis},
      logo = coalesce(${logo?.bytes ?? null}::bytea, logo), logo_type = coalesce(${logo?.type ?? null}, logo_type),
      updated_at = now()
    where id = ${id}`);
  await refreshCompanies(true);
}

/** An added company's logo, or null. */
export async function companyLogo(id: string): Promise<{ bytes: Buffer; type: string } | null> {
  if (isHr() || BUILT_IN_BRANDS.some((b) => b.id === id)) return null;
  const db = getDb();
  await ensureTable(db);
  const [row] = await query<{ logo: Buffer | null; logo_type: string | null }>(db, sql`select logo, logo_type from public.companies where id = ${id}`);
  return row?.logo && row.logo_type ? { bytes: Buffer.from(row.logo), type: row.logo_type } : null;
}

