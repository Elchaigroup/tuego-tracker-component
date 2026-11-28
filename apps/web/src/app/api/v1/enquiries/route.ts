import { z } from "zod";
import { apiJson, guard, listForApi } from "@/server/team-api";

// GET /api/v1/enquiries: enquiries for the mail team, oldest first, with the reply to send. Contract: docs/team-api.md.
export const dynamic = "force-dynamic";

const query = z.object({
  status: z.enum(["unreplied", "replied", "all"]).default("unreplied"),
  since: z.iso.datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export async function GET(req: Request) {
  const caller = await guard(req);
  if (caller instanceof Response) return caller;
  const sp = new URL(req.url).searchParams;
  const parsed = query.safeParse({ status: sp.get("status") ?? undefined, since: sp.get("since") ?? undefined, limit: sp.get("limit") ?? undefined });
  if (!parsed.success) return apiJson({ error: "invalid_query", message: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") }, 400);
  return apiJson(await listForApi(caller, parsed.data));
}
