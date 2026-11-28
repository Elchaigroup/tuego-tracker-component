import { apiJson, findForApi, guard, listTemplates, toApiEnquiry } from "@/server/team-api";

// GET /api/v1/enquiries/{id}: one enquiry with the reply to send.
export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const caller = await guard(req);
  if (caller instanceof Response) return caller;
  const { id } = await params;
  const e = await findForApi(caller, id);
  if (!e) return apiJson({ error: "not_found" }, 404);
  return apiJson({ data: toApiEnquiry(e, await listTemplates(caller.db), caller.brand) });
}
