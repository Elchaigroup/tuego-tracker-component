import { z } from "zod";
import { enquiryFigures, FIGURE_DAYS } from "@/server/enquiry-figures";
import { apiJson, guard } from "@/server/team-api";

// GET /api/v1/figures/enquiries: each enquiry's day, ad tags and outcome, with nothing personal. Contract: docs/team-api.md.
export const dynamic = "force-dynamic";

const DAY_MS = 86_400_000;

const query = z
  .object({ from: z.iso.date(), to: z.iso.date() })
  .refine((q) => q.from <= q.to, { path: ["to"], message: "must not be before from" })
  .refine((q) => (Date.parse(q.to) - Date.parse(q.from)) / DAY_MS < FIGURE_DAYS, { path: ["to"], message: `at most ${FIGURE_DAYS} days a request` });

export async function GET(req: Request) {
  const caller = await guard(req);
  if (caller instanceof Response) return caller;
  const sp = new URL(req.url).searchParams;
  const parsed = query.safeParse({ from: sp.get("from") ?? undefined, to: sp.get("to") ?? undefined });
  if (!parsed.success) return apiJson({ error: "invalid_query", message: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") }, 400);
  return apiJson({ brand: caller.brand.id, enquiries: await enquiryFigures(caller.db, parsed.data) });
}
