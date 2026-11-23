import { LABELS, type QualificationStatus } from "@tuego/core";

export function StatusBadge({ status }: { status: QualificationStatus }) {
  return <span className={`tt-badge tt-badge-${status}`}>{LABELS.status[status]}</span>;
}
