/** HTML is authored by an administrator. Never insert it into the tracker's document;
 * previews must use the sandboxed iframe below. The mailer sends it as email HTML. */
export interface ReplySignature { html: string; text: string }

export const SIGNATURE_HTML_LIMIT = 50_000;
export const SIGNATURE_TEXT_LIMIT = 10_000;

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
}

/** The original plain-text reply stays readable; enquiry fields never become HTML. */
export function withSignature(body: string, signature: ReplySignature | null) {
  if (!signature) return { body };
  return {
    body: `${body.trimEnd()}\n\n${signature.text}`,
    html: `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6">${escapeHtml(body).replace(/\r\n|\r|\n/g, "<br>")}</div><br>${signature.html}`,
  };
}

/** Defense in depth for the sandboxed, opaque-origin preview. No scripts or forms. */
export function signaturePreviewDocument(html: string) {
  return `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'"><meta name="referrer" content="no-referrer"></head><body style="margin:12px;background:white;color:black">${html}</body></html>`;
}
