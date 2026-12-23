import { LABELS, type AuditEntry } from "@tuego/core";
import { formatDateTime } from "./format";
import { englishT, type Translate } from "./i18n";

const show = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : typeof v === "string" ? v : JSON.stringify(v));

/** Audit fields are stored as code names; show them with the same wording as the review form. */
const FIELD_LABELS: Record<string, string> = {
  reviewer: "Reviewer",
  status: "Qualification status",
  reason: "Qualification reason",
  salesConversationHeld: "Sales conversation held",
  walkthroughHeld: "Walkthrough held",
  agreedNextStep: "Agreed next step",
  decisionRole: "Role in the decision",
  workflowFit: "Workflow fit",
  checklistAnswers: "Checklist answers",
  isTest: "Test record",
  followUp: "Follow-up",
  followUpNote: "Follow-up note",
  account_id: "Ad account",
  disconnected: "Disconnected",
};
const VALUE_LABELS: Record<string, Record<string, string>> = { followUp: LABELS.followUp, status: LABELS.status, decisionRole: LABELS.decisionRole, workflowFit: LABELS.workflowFit };

function showValue(field: string, v: unknown, t: Translate): string {
  if (typeof v === "boolean") return t(v ? "Yes" : "No");
  // Checklist answers are stored as "yes,,no": shown point by point, an open point as a dash.
  if (field === "checklistAnswers" && typeof v === "string") {
    return v.split(",").map((a) => (a === "yes" ? t("Yes") : a === "no" ? t("No") : "—")).join(" · ");
  }
  const label = typeof v === "string" ? VALUE_LABELS[field]?.[v] : undefined;
  return label ? t(label) : show(v);
}

export function AuditLog({ entries, title, t = englishT }: { entries: AuditEntry[]; title?: string; t?: Translate }) {
  return (
    <section className="tt-card">
      <h3 className="tt-h3">{title ?? t("Change history")}</h3>
      {entries.length === 0 ? (
        <p className="tt-empty">{t("No changes yet.")}</p>
      ) : (
        <ol className="tt-audit">
          {entries.map((a) => (
            <li key={a.id}>
              <span className="tt-sub">{formatDateTime(a.at)}</span> <AuditLine t={t} actor={a.actor} field={t(FIELD_LABELS[a.field] ?? a.field)} from={showValue(a.field, a.from, t)} to={showValue(a.field, a.to, t)} />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** "{actor} changed {field} from {from} to {to}", with the values styled. The template is translated whole, then split on its placeholders. */
function AuditLine({ t, actor, field, from, to }: { t: Translate; actor: string; field: string; from: string; to: string }) {
  const template = t("{actor} changed {field} from {from} to {to}");
  const parts = template.split(/(\{\w+\})/);
  return (
    <>
      {parts.map((p, i) => {
        switch (p) {
          case "{actor}":
            return <strong key={i}>{actor}</strong>;
          case "{field}":
            return <code key={i}>{field}</code>;
          case "{from}":
            return <em key={i}>{from}</em>;
          case "{to}":
            return <em key={i}>{to}</em>;
          default:
            return p;
        }
      })}
    </>
  );
}
