import { LABELS, type QualificationStatus } from "@tuego/core";

export function StatusBadge({ status }: { status: QualificationStatus }) {
  return <span className={`tt-badge tt-badge-${status}`}>{LABELS.status[status]}</span>;
}

export type CampaignState = "active" | "paused" | "ended" | "unknown";

/** Map platform statuses (LinkedIn ACTIVE/PAUSED/COMPLETED…, Google ENABLED/PAUSED/REMOVED, Meta ACTIVE/PAUSED…) to one scale. */
export function campaignState(status: string | null | undefined): CampaignState {
  const s = (status ?? "").toUpperCase();
  if (s === "ACTIVE" || s === "ENABLED") return "active";
  if (s === "PAUSED" || s === "CAMPAIGN_PAUSED" || s === "ADSET_PAUSED" || s === "DRAFT" || s === "PENDING") return "paused";
  if (s === "") return "unknown";
  return "ended";
}

const CAMPAIGN_LABEL: Record<CampaignState, string> = { active: "Active", paused: "Paused", ended: "Ended", unknown: "Unknown" };

/** Active / Paused / Ended badge; the platform's own status shows on hover. */
export function CampaignStatusBadge({ status }: { status: string | null | undefined }) {
  const state = campaignState(status);
  return (
    <span className={`tt-badge tt-campaign-${state}`} title={status ? `Platform status: ${status}` : undefined}>
      {CAMPAIGN_LABEL[state]}
    </span>
  );
}
