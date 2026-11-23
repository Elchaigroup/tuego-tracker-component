import { formatDateTime } from "./format";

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
}

/** Who can sign in and review enquiries. */
export function ReviewerList({ reviewers, allowedDomain, addAction, toggleAction }: ReviewerListProps) {
  return (
    <section className="tt-card">
      <h3 className="tt-h3">Who can review</h3>
      <p className="tt-sub">
        Sign-in needs a Google account{allowedDomain ? ` on @${allowedDomain}` : ""} that is on this list and active.
      </p>
      <div className="tt-table-wrap">
        <table className="tt-table">
          <thead>
            <tr>
              <th>Reviewer</th>
              <th>Role</th>
              <th>Status</th>
              <th>Added</th>
              <th>Last sign-in</th>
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
                <td>{r.role === "admin" ? "Admin" : "Reviewer"}</td>
                <td>{r.active ? "Active" : "Inactive"}</td>
                <td>
                  {formatDateTime(r.addedAt)}
                  {r.addedBy && <div className="tt-sub">by {r.addedBy}</div>}
                </td>
                <td>{formatDateTime(r.lastSignInAt)}</td>
                {toggleAction && (
                  <td>
                    <form action={toggleAction}>
                      <input type="hidden" name="email" value={r.email} />
                      <input type="hidden" name="active" value={r.active ? "false" : "true"} />
                      <button className="tt-button tt-button-ghost" type="submit">
                        {r.active ? "Deactivate" : "Reactivate"}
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
            Email
            <input type="email" name="email" required placeholder={allowedDomain ? `name@${allowedDomain}` : "name@example.com"} />
          </label>
          <label>
            Name
            <input type="text" name="name" />
          </label>
          <label>
            Role
            <select name="role" defaultValue="reviewer">
              <option value="reviewer">Reviewer</option>
              <option value="admin">Admin</option>
            </select>
          </label>
          <button className="tt-button" type="submit">
            Add reviewer
          </button>
        </form>
      )}
    </section>
  );
}
