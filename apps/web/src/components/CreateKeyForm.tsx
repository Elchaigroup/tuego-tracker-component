"use client";

import { useActionState } from "react";

/** Creates a team API key and shows it once. */
export function CreateKeyForm({
  action,
  labels,
}: {
  action: (prev: { key?: string; error?: string } | null, fd: FormData) => Promise<{ key?: string; error?: string }>;
  labels: { name: string; placeholder: string; create: string; creating: string; copyNow: string };
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <div>
      <form action={formAction} className="tt-form tt-form-inline">
        <label>
          {labels.name}
          <input name="name" required maxLength={100} placeholder={labels.placeholder} />
        </label>
        <button className="tt-button" type="submit" disabled={pending}>
          {pending ? labels.creating : labels.create}
        </button>
      </form>
      {state?.error && <p className="banner banner-error">{state.error}</p>}
      {state?.key && (
        <div className="banner api-key-once">
          <p>{labels.copyNow}</p>
          <code>{state.key}</code>
        </div>
      )}
    </div>
  );
}
