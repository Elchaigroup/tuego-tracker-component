import { z } from "zod";
import { apiJson, findForApi, guard, listTemplates, markReplied, toApiEnquiry } from "@/server/team-api";
import { getSignature } from "@/server/reply-signature";

// POST /api/v1/enquiries/{id}/replied: the mail team's system reports it has emailed the client.
export const dynamic = "force-dynamic";

const body = z.object({
  by: z.string().trim().max(200).optional(),
  sent_at: z.iso.datetime({ offset: true }).optional(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const caller = await guard(req);
  if (caller instanceof Response) return caller;
  const { id } = await params;
  const text = await req.text();
  if (text.length > 4096) return apiJson({ error: "payload_too_large" }, 413);
  let raw: unknown = {};
  if (text.trim()) {
    try {
      raw = JSON.parse(text);
    } catch {
      return apiJson({ error: "invalid_json" }, 400);
    }
  }
  const input = body.safeParse(raw);
  if (!input.success) return apiJson({ error: "invalid_body", message: input.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") }, 400);
  const e = await findForApi(caller, id);
  if (!e) return apiJson({ error: "not_found" }, 404);
  const updated = await markReplied(caller, e, { by: input.data.by, sentAt: input.data.sent_at ? new Date(input.data.sent_at).toISOString() : undefined });
  const [templates, signature] = await Promise.all([listTemplates(caller.db), getSignature(caller.db)]);
  return apiJson({ data: toApiEnquiry(updated, templates, caller.brand, signature) });
}
