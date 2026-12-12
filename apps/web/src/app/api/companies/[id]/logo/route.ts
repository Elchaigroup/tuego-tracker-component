import { companyLogo } from "@/server/companies";

// An added company's logo for the header and the report cover. Logos are not secret; the report's
// headless browser has no session, so this needs none.
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const logo = /^[a-z0-9_]{1,40}$/.test(id) ? await companyLogo(id) : null;
  if (!logo) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(logo.bytes), {
    headers: {
      "Content-Type": logo.type,
      // The address changes with each new logo (?v=), so it can be kept.
      "Cache-Control": "private, max-age=31536000, immutable",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
