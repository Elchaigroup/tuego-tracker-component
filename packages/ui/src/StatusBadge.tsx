import { LABELS, type QualificationStatus } from "@tuego/core";
import { englishT, type Translate } from "./i18n";

export function StatusBadge({ status, t = englishT }: { status: QualificationStatus; t?: Translate }) {
  return <span className={`tt-badge tt-badge-${status}`}>{t(LABELS.status[status])}</span>;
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
export function CampaignStatusBadge({ status, t = englishT }: { status: string | null | undefined; t?: Translate }) {
  const state = campaignState(status);
  return (
    <span className={`tt-badge tt-campaign-${state}`} title={status ? t("Platform status: {status}", { status }) : undefined}>
      {t(`${CAMPAIGN_LABEL[state]}|campaign`)}
    </span>
  );
}
