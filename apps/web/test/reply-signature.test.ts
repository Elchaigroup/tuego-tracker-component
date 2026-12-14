import { describe, expect, it } from "vitest";
import { auditLog } from "@/db/schema";
import { BUILT_IN_BRANDS } from "@/lib/brands";
import { signaturePreviewDocument, withSignature } from "@/lib/reply-signature";
import { getSignature, saveSignature, signatureInput } from "@/server/reply-signature";
import { listForApi, saveTemplate, type ApiCaller } from "@/server/team-api";
import { enquiries } from "@/db/schema";
import { payload, seedSite, testDb } from "./helpers";
import { enquiryPayloadSchema } from "@tuego/core";
import { ingestEnquiry } from "@/server/ingest";

const signature = { html: '<table><tr><td><img src="https://example.com/logo.png" alt="TUEGO"></td><td>Charles David<br><a href="mailto:charles@elchaigroup.com">Email</a></td></tr></table>', text: 'Charles David\nTUEGO\ncharles@elchaigroup.com' };

describe("reply signature", () => {
  it("includes the saved signature in topic and fallback API replies, isolates brands, and supports removal", async () => {
    const a = await testDb(), b = await testDb();
    try {
      const site = await seedSite(a.db);
      await ingestEnquiry(a.db, site, enquiryPayloadSchema.parse(payload({}, { full_name: 'Sara <b>Khan</b>', company: 'Acme & Co' })), { ip: null, userAgent: null });
      await saveTemplate(a.db, 'default', 'Hello {first_name}', 'Hi {full_name},\nAbout {company}.', 'admin@example.com');
      const caller = { db: a.db, brand: BUILT_IN_BRANDS[0] } as ApiCaller;
      const query = () => listForApi(caller, { status: 'unreplied', limit: 100 });
      expect((await query()).data[0]?.reply).not.toHaveProperty('html');
      await saveSignature(a.db, signature, 'admin@example.com');
      let reply = (await query()).data[0]!.reply!;
      expect(reply.body).toContain('Acme & Co.\n\nCharles David\nTUEGO');
      expect(reply.html).toContain('Sara &lt;b&gt;Khan&lt;/b&gt;');
      expect(reply.html).toContain('Acme &amp; Co.');
      expect(reply.html).toContain(signature.html);
      await saveTemplate(a.db, 'operations', 'Operations', 'Specific reply', 'admin@example.com');
      reply = (await query()).data[0]!.reply!;
      expect(reply.template).toBe('operations');
      expect(reply.html?.match(/Charles David/g)).toHaveLength(1);
      expect(await getSignature(b.db)).toBeNull();
      expect((await a.db.select().from(enquiries))[0]?.repliedAt).toBeNull();
      await saveSignature(a.db, { html: '', text: '' }, 'admin@example.com');
      expect((await query()).data[0]!.reply).toEqual({ to: 'sample.person@acme.ae', subject: 'Operations', body: 'Specific reply', template: 'operations' });
      expect((await a.db.select().from(auditLog)).filter(x => x.entity === 'reply_signature')).toHaveLength(2);
    } finally { await a.close(); await b.close(); }
  });

  it("requires both formats and bounds stored HTML", () => {
    expect(signatureInput.safeParse({ html: '<b>Charles</b>', text: '' }).success).toBe(false);
    expect(signatureInput.safeParse({ html: 'x'.repeat(50_001), text: 'Charles' }).success).toBe(false);
    expect(signatureInput.safeParse({ html: '', text: '' }).success).toBe(true);
  });

  it("keeps enquiry HTML inert and signature content out of the subject", () => {
    expect(withSignature('<img src=x onerror=alert(1)>\r\nمرحبا', signature).html).toContain('&lt;img src=x onerror=alert(1)&gt;<br>مرحبا');
    expect(withSignature('Unchanged\n', null)).toEqual({ body: 'Unchanged\n' });
  });

  it("puts a restrictive CSP before even unsaved preview content", () => {
    const preview = signaturePreviewDocument('<script>alert(1)</script>');
    expect(preview.indexOf("default-src 'none'")).toBeLessThan(preview.indexOf('<script>'));
    expect(preview).toContain("form-action 'none'; base-uri 'none'");
  });
});
