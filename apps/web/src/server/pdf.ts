import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// Print a page to PDF with headless Chromium (installed in the Docker image; Google Chrome on a Mac for local
// development). The page decides its own size and margins with CSS @page.

const CANDIDATES = [process.env.CHROMIUM_PATH, "/usr/bin/chromium", "/usr/bin/chromium-browser", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"];
const TIMEOUT_MS = 90_000;
/** Chromium takes a few hundred MB per render; two at once is plenty for this server. */
const MAX_CONCURRENT = 2;
let running = 0;

export class PdfBusyError extends Error {}

export function chromiumPath(): string | null {
  return CANDIDATES.find((p): p is string => Boolean(p && existsSync(p))) ?? null;
}

export async function printToPdf(url: string): Promise<Buffer> {
  const bin = chromiumPath();
  if (!bin) throw new Error("Chromium is not installed, so PDFs cannot be generated. Set CHROMIUM_PATH.");
  if (running >= MAX_CONCURRENT) throw new PdfBusyError("Another report is being generated. Try again in a moment.");
  running++;
  const dir = await mkdtemp(path.join(tmpdir(), "tuego-pdf-"));
  const out = path.join(dir, "report.pdf");
  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(
        bin,
        [
          "--headless=new",
          "--disable-gpu",
          // Runs in its own container and only ever opens this app's own report page.
          "--no-sandbox",
          "--disable-dev-shm-usage",
          "--no-first-run",
          "--no-default-browser-check",
          "--hide-scrollbars",
          `--user-data-dir=${path.join(dir, "profile")}`,
          "--no-pdf-header-footer",
          "--print-to-pdf-no-header",
          "--run-all-compositor-stages-before-draw",
          "--virtual-time-budget=15000",
          `--print-to-pdf=${out}`,
          url,
        ],
        { stdio: ["ignore", "ignore", "pipe"] },
      );
      let stderr = "";
      child.stderr.on("data", (d) => (stderr = (stderr + String(d)).slice(-2000)));
      const timer = setTimeout(() => child.kill("SIGKILL"), TIMEOUT_MS);
      child.on("error", (e) => {
        clearTimeout(timer);
        reject(e);
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        if (existsSync(out)) resolve();
        else reject(new Error(`Chromium exited with ${code} without writing a PDF. ${stderr.trim().split("\n").slice(-3).join(" ")}`));
      });
    });
    return await readFile(out);
  } finally {
    running--;
    await rm(dir, { recursive: true, force: true });
  }
}
