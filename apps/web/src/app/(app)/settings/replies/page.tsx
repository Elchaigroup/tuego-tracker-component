import Link from "next/link";
import { and, count, eq, isNull } from "drizzle-orm";
import { LABELS, type Workflow } from "@tuego/core";
import { formatDateTime } from "@tuego/ui";
import { apiKeys, enquiries } from "@/db/schema";
import { commercialBrandDb } from "@/lib/brand";
import { env } from "@/lib/env";
import { getT } from "@/lib/i18n";
import { requireUser } from "@/lib/session";
import { CreateKeyForm } from "@/components/CreateKeyForm";
import { ReplySignatureForm } from "@/components/ReplySignatureForm";
import { signaturePreviewDocument, withSignature } from "@/lib/reply-signature";
import { getSignature } from "@/server/reply-signature";
import { PLACEHOLDERS, REPLY_TOPICS, fillTemplate, listTemplates } from "@/server/team-api";
import { createKeyAction, revokeKeyAction, saveSignatureAction, saveTemplateAction } from "./actions";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("Replies and team API") };
}

/** Settings → Replies: what the mail team sends each client, by topic, and the keys their system uses to read enquiries. */
export default async function RepliesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const isAdmin = user.role === "admin";
  const { t } = await getT();
  const { db, brand } = await commercialBrandDb();
  const [templates, keys, [waiting], signature] = await Promise.all([
    listTemplates(db),
    db.select().from(apiKeys).orderBy(apiKeys.createdAt),
    db
      .select({ n: count() })
      .from(enquiries)
      .where(and(isNull(enquiries.repliedAt), eq(enquiries.isSpam, false), eq(enquiries.isTest, false), eq(enquiries.isSample, false))),
    getSignature(db),
  ]);
  const endpoint = `${env.appUrl()}/api/v1/enquiries`;
  const topicLabel = (topic: string) => (topic === "default" ? t("Any other topic (fallback)") : t(LABELS.workflow[topic as Workflow]));
  // Preview with made-up details, never a real client's.
  const sample = { first_name: "Sara", full_name: "Sara Khan", company: "Acme Trading", role: "HR Director", city: t("Dubai"), request: "8 × H200 · 1–3 months · from 2027-01", brand: brand.name };

  return (
    <div className="stack">
      <div>
        <p className="tt-sub">
          <Link href="/settings" className="tt-link-quiet">
            ← {t("Settings")}
          </Link>
        </p>
        <h1>{t("Replies and team API")}</h1>
        <p className="tt-sub">
          {t(
            "The mail team's system reads new {brand} enquiries from the address below, emails each client the reply written here for their topic, then marks the enquiry as replied.",
            { brand: brand.name },
          )}
        </p>
      </div>
      {sp.saved && <p className="banner">{t("Reply saved: {topic}.", { topic: topicLabel(sp.saved) })}</p>}
      {sp.signature_saved && <p className="banner">{t("Signature saved. It will be included in future replies.")}</p>}
      {sp.error && <p className="banner banner-error">{t("Something went wrong: {error}.", { error: sp.error.replace(/_/g, " ") })}</p>}

      <section className="tt-card" id="signature" aria-labelledby="signature-h">
        <h2 className="tt-h2" id="signature-h">{t("Email signature")}</h2>
        <p className="tt-sub">{t("One signature for all {brand} replies, including the fallback. Upload your HTML signature or paste it below, then save.", { brand: brand.name })}</p>
        {signature && <p className="tt-sub">{t("Saved {when} by {who}", { when: formatDateTime(signature.updatedAt), who: signature.updatedBy ?? "—" })}</p>}
        <ReplySignatureForm key={`${brand.id}:${signature?.updatedAt ?? "none"}`} initialHtml={signature?.html ?? ""} initialText={signature?.text ?? ""} disabled={!isAdmin} action={saveSignatureAction} labels={{
          upload: t("Upload HTML signature"), html: t("Signature HTML"), text: t("Plain-text signature"), save: t("Save signature"), saving: t("Saving…"),
          preview: t("Signature preview"), empty: t("No signature set."), invalidFile: t("Choose an HTML file smaller than 50 KB."), remove: t("Clear signature fields"),
          help: t("The plain-text version is used by email clients that do not show HTML. Clear both fields and save to remove the signature."),
        }} />
      </section>

      <section className="tt-card">
        <h3 className="tt-h3">{t("Connection for the team")}</h3>
        <dl className="api-facts">
          <div>
            <dt>{t("Address")}</dt>
            <dd>
              <code>GET {endpoint}</code>
            </dd>
          </div>
          <div>
            <dt>{t("Sign-in")}</dt>
            <dd>
              <code>Authorization: Bearer tt_…</code> {t("(an API key from below)")}
            </dd>
          </div>
          <div>
            <dt>{t("After emailing")}</dt>
            <dd>
              <code>POST {endpoint}/&#123;id&#125;/replied</code>
            </dd>
          </div>
          <div>
            <dt>{t("Waiting for a reply")}</dt>
            <dd>{t("{n} enquiries", { n: waiting?.n ?? 0 })}</dd>
          </div>
        </dl>
        <p className="tt-sub">{t("Full instructions for the team's developer are in docs/team-api.md in the repository.")}</p>
      </section>

      <section className="stack" aria-labelledby="replies-h">
        <div>
          <h2 className="tt-h2" id="replies-h">
            {t("Replies by topic")}
          </h2>
          <p className="tt-sub">
            {t("Clients choose a topic on the form. Each enquiry comes with the reply for its topic, filled in; topics with no reply of their own use the fallback. Leave both boxes empty to remove a reply.")}{" "}
            {t("Placeholders:")} {PLACEHOLDERS.map((p) => <code key={p}>{`{${p}}`} </code>)}
          </p>
        </div>
        {REPLY_TOPICS.map((topic) => {
          const tpl = templates.find((x) => x.topic === topic);
          const vars = { ...sample, topic: topic === "default" ? t("Other") : t(LABELS.workflow[topic as Workflow]) };
          return (
            <section key={topic} id={`reply-${topic}`} className="tt-card reply-card">
              <div className="tt-panel-head">
                <h3 className="tt-h3">{topicLabel(topic)}</h3>
                {tpl ? (
                  <span className="tt-sub">{t("Saved {when} by {who}", { when: formatDateTime(tpl.updatedAt), who: tpl.updatedBy ?? "—" })}</span>
                ) : (
                  <span className="tt-pill">{topic === "default" ? t("Not set") : t("Uses the fallback")}</span>
                )}
              </div>
              <div className="reply-grid">
                <form action={saveTemplateAction} className="tt-form reply-form">
                  <input type="hidden" name="topic" value={topic} />
                  <label>
                    {t("Subject")}
                    <input name="subject" defaultValue={tpl?.subject ?? ""} maxLength={300} disabled={!isAdmin} placeholder={t("e.g. Your {brand} walkthrough, {first_name}", { brand: brand.name })} />
                  </label>
                  <label>
                    {t("Message")}
                    <textarea
                      name="body"
                      rows={9}
                      defaultValue={tpl?.body ?? ""}
                      maxLength={10000}
                      disabled={!isAdmin}
                      placeholder={t("Hi {first_name},\n\nThank you for your interest in {brand} for {topic} at {company}…")}
                    />
                  </label>
                  {isAdmin && (
                    <button className="tt-button" type="submit">
                      {t("Save reply")}
                    </button>
                  )}
                </form>
                <div className="reply-preview" aria-label={t("Preview")}>
                  <p className="reply-preview-label">{t("Preview (made-up client: Sara Khan, HR Director, Acme Trading)")}</p>
                  {tpl ? (
                    <>
                      <p className="reply-preview-subject">{fillTemplate(tpl.subject, vars)}</p>
                      {signature ? <iframe title={`${t("Preview")} — ${topicLabel(topic)}`} sandbox="" referrerPolicy="no-referrer" srcDoc={signaturePreviewDocument(withSignature(fillTemplate(tpl.body, vars), signature).html!)} className="signature-preview reply-email-preview" /> : <p className="reply-preview-body">{fillTemplate(tpl.body, vars)}</p>}
                    </>
                  ) : (
                    <p className="tt-empty">{t("Save a reply to see it here.")}</p>
                  )}
                </div>
              </div>
            </section>
          );
        })}
      </section>

      <section className="tt-card" id="keys">
        <h3 className="tt-h3">{t("API keys")}</h3>
        <p className="tt-sub">
          {t("Each key reads {brand} enquiries, including clients' names, emails and phone numbers. Give one to the mail team's system only, over a private channel, and revoke it if it leaks.", {
            brand: brand.name,
          })}
        </p>
        {isAdmin && (
          <CreateKeyForm
            action={createKeyAction}
            labels={{
              name: t("Name"),
              placeholder: t("e.g. Mail team"),
              create: t("Create key"),
              creating: t("Creating…"),
              copyNow: t("Copy this key now and send it to the team privately. It is not shown again."),
            }}
          />
        )}
        {keys.length === 0 ? (
          <p className="tt-empty">{t("No keys yet.")}</p>
        ) : (
          <div className="tt-table-wrap">
            <table className="tt-table">
              <thead>
                <tr>
                  <th>{t("Name")}</th>
                  <th>{t("Key")}</th>
                  <th>{t("Created")}</th>
                  <th>{t("Last used")}</th>
                  <th>{t("Status")}</th>
                  {isAdmin && <th />}
                </tr>
              </thead>
              <tbody>
                {keys.map((k) => (
                  <tr key={k.id}>
                    <td>{k.name}</td>
                    <td>
                      <code>{k.keyPrefix}…</code>
                    </td>
                    <td>
                      {formatDateTime(k.createdAt)}
                      <div className="tt-sub">{k.createdBy}</div>
                    </td>
                    <td>{k.lastUsedAt ? formatDateTime(k.lastUsedAt) : t("Never")}</td>
                    <td>{k.revokedAt ? t("Revoked") : t("Active")}</td>
                    {isAdmin && (
                      <td>
                        {!k.revokedAt && (
                          <form action={revokeKeyAction}>
                            <input type="hidden" name="id" value={k.id} />
                            <button className="tt-button tt-button-ghost" type="submit">
                              {t("Revoke")}
                            </button>
                          </form>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
