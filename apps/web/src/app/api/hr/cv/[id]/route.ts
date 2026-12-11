import { getDb } from "@/db/client";
import { isHr } from "@/lib/hr";
import { currentUser } from "@/lib/session";
import { getCv } from "@/server/hr/applicants";

export const dynamic = "force-dynamic";

/** An applicant's CV. PDFs open in the browser; Word files download. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isHr()) return new Response("Not found", { status: 404 });
  if (!(await currentUser())) return new Response("Sign in first", { status: 401 });
  const cv = await getCv(getDb(), (await params).id);
  if (!cv) return new Response("Not found", { status: 404 });
  const inline = cv.mime === "application/pdf" && !new URL(req.url).searchParams.has("download");
  return new Response(new Uint8Array(cv.data), {
    headers: {
      "Content-Type": cv.mime,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${cv.fileName.replace(/[^\x20-\x7e]|["\\]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(cv.fileName)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
