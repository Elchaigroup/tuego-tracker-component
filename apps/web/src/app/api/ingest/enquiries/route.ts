import { getDb } from "@/db/client";
import { brands } from "@/lib/brands";
import { refreshCompanies } from "@/server/companies";
import { handleIngestOptions, handleIngestPost } from "@/server/ingest";

const brandDbs = async () => {
  await refreshCompanies();
  return brands().map((b) => getDb(b.id));
};

// Public endpoint the brands' websites post enquiries to: TUEGO's "Book a walkthrough" and Center AI Vision's GPU capacity
// request. Contract: docs/ingest-contract.md.
export const dynamic = "force-dynamic";

export async function OPTIONS(req: Request) {
  return handleIngestOptions(await brandDbs(), req);
}

export async function POST(req: Request) {
  try {
    return await handleIngestPost(await brandDbs(), req);
  } catch (err) {
    console.error("ingest failed", err);
    const origin = req.headers.get("origin");
    return Response.json(
      { error: "server_error" },
      { status: 500, headers: origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {} },
    );
  }
}
