import type { AuditEntry } from "@tuego/core";
import { formatDateTime } from "./format";

const show = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : typeof v === "string" ? v : JSON.stringify(v));

export function AuditLog({ entries, title = "Change history" }: { entries: AuditEntry[]; title?: string }) {
  return (
    <section className="tt-card">
      <h3 className="tt-h3">{title}</h3>
      {entries.length === 0 ? (
        <p className="tt-empty">No changes yet.</p>
      ) : (
        <ol className="tt-audit">
          {entries.map((a) => (
            <li key={a.id}>
              <span className="tt-sub">{formatDateTime(a.at)}</span> <strong>{a.actor}</strong> changed <code>{a.field}</code> from{" "}
              <em>{show(a.from)}</em> to <em>{show(a.to)}</em>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
