import { formatDateTime } from "./format";
import { englishT, type Translate } from "./i18n";

export interface ReviewerRow {
  email: string;
  name?: string | null;
  role: "admin" | "reviewer";
  active: boolean;
  addedBy?: string | null;
  addedAt?: string | null;
  lastSignInAt?: string | null;
}

export interface ReviewerListProps {
  reviewers: ReviewerRow[];
  /** Domain new reviewers must belong to, shown as a hint. */
  allowedDomain?: string;
  /** Form action to add a reviewer (fields: email, name, role). Omit for read-only. */
  addAction?: (formData: FormData) => void | Promise<void>;
  /** Form action to switch a reviewer on or off (fields: email, active). */
  toggleAction?: (formData: FormData) => void | Promise<void>;
  t?: Translate;
}

/** Who can sign in and review enquiries. */
export function ReviewerList({ reviewers, allowedDomain, addAction, toggleAction, t = englishT }: ReviewerListProps) {
  return (
    <section className="tt-card">
      <h3 className="tt-h3">{t("Who can review")}</h3>
      <p className="tt-sub">
        {allowedDomain
          ? t("Sign-in needs a Google account on @{domain} that is on this list and active.", { domain: allowedDomain })
          : t("Sign-in needs a Google account that is on this list and active.")}
      </p>
      <div className="tt-table-wrap">
        <table className="tt-table">
          <thead>
            <tr>
              <th>{t("Reviewer")}</th>
              <th>{t("Role")}</th>
              <th>{t("Status")}</th>
              <th>{t("Added")}</th>
              <th>{t("Last sign-in")}</th>
              {toggleAction && <th />}
            </tr>
          </thead>
          <tbody>
            {reviewers.map((r) => (
              <tr key={r.email} className={r.active ? undefined : "tt-row-muted"}>
                <td>
                  {r.name && <strong>{r.name}</strong>}
                  <div className={r.name ? "tt-sub" : undefined}>{r.email}</div>
                </td>
                <td>{r.role === "admin" ? t("Admin") : t("Reviewer")}</td>
                <td>{r.active ? t("Active") : t("Inactive")}</td>
                <td>
                  {formatDateTime(r.addedAt)}
                  {r.addedBy && <div className="tt-sub">{t("by {name}", { name: r.addedBy })}</div>}
                </td>
                <td>{formatDateTime(r.lastSignInAt)}</td>
                {toggleAction && (
                  <td>
                    <form action={toggleAction}>
                      <input type="hidden" name="email" value={r.email} />
                      <input type="hidden" name="active" value={r.active ? "false" : "true"} />
                      <button className="tt-button tt-button-ghost" type="submit">
                        {r.active ? t("Deactivate") : t("Reactivate")}
                      </button>
                    </form>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {addAction && (
        <form action={addAction} className="tt-form tt-form-inline">
          <label>
            {t("Email")}
            <input type="email" name="email" required placeholder={allowedDomain ? `name@${allowedDomain}` : "name@example.com"} />
          </label>
          <label>
            {t("Name")}
            <input type="text" name="name" />
          </label>
          <label>
            {t("Role")}
            <select name="role" defaultValue="reviewer">
              <option value="reviewer">{t("Reviewer")}</option>
              <option value="admin">{t("Admin")}</option>
            </select>
          </label>
          <button className="tt-button" type="submit">
            {t("Add reviewer")}
          </button>
        </form>
      )}
    </section>
  );
}
