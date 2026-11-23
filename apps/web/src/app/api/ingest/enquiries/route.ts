import { getDb } from "@/db/client";
import { handleIngestOptions, handleIngestPost } from "@/server/ingest";

// Public endpoint the marketing site posts "Book a walkthrough" enquiries to. Contract: docs/ingest-contract.md.
export const dynamic = "force-dynamic";

export async function OPTIONS(req: Request) {
  return handleIngestOptions(getDb(), req);
}

export async function POST(req: Request) {
  try {
    return await handleIngestPost(getDb(), req);
  } catch (err) {
    console.error("ingest failed", err);
    const origin = req.headers.get("origin");
    return Response.json(
      { error: "server_error" },
      { status: 500, headers: origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {} },
    );
  }
}
