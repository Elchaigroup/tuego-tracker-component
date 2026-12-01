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

/**
 * An ad's own state. Meta reports ads still in review or being processed (PENDING_REVIEW, IN_PROCESS, WITH_ISSUES,
 * PREAPPROVED) as part of a running campaign, so they count as active; REMOVED means the platform stopped returning
 * the ad (archived or deleted there).
 */
export function adState(status: string | null | undefined): CampaignState {
  const s = (status ?? "").toUpperCase();
  if (["PENDING_REVIEW", "IN_PROCESS", "WITH_ISSUES", "PREAPPROVED"].includes(s)) return "active";
  return campaignState(s);
}

/** True for an ad that is still running or about to (and for rows with no ad status, such as campaign-level rows). */
export const adIsOpen = (status: string | null | undefined) => ["active", "unknown"].includes(adState(status));

/** Paused / Ended badge for an ad whose own status differs from running; nothing for a running ad. */
export function AdStatusBadge({ status, t = englishT }: { status: string | null | undefined; t?: Translate }) {
  const state = adState(status);
  if (state === "active" || state === "unknown") return null;
  return (
    <span className={`tt-badge tt-campaign-${state}`} title={status ? t("Platform status: {status}", { status }) : undefined}>
      {t(`${CAMPAIGN_LABEL[state]}|campaign`)}
    </span>
  );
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
