import type { ReactNode } from "react";
import type { AdPreview as Preview, AdPreviewKind, Platform } from "@tuego/core";
import { englishT, type Translate } from "./i18n";

const LABEL: Record<Exclude<AdPreviewKind, "manage">, string> = {
  video: "Watch video",
  preview: "Preview ad",
  facebook: "Facebook post",
  instagram: "Instagram post",
  linkedin: "LinkedIn post",
};
const MANAGE: Record<Platform, string> = { meta: "Open in Ads Manager", linkedin: "Open in Campaign Manager", google_ads: "Open in Google Ads", microsoft_ads: "Open in Microsoft Advertising", tiktok: "Open in TikTok Ads Manager" };

/**
 * An ad's name with a small thumbnail and links to see the ad itself (YouTube video, Meta preview and posts,
 * LinkedIn post, the ad in the platform's manager). Links open in a new tab and send no referrer.
 */
export function AdName({
  name,
  preview,
  platform,
  t = englishT,
}: {
  name: ReactNode;
  preview?: Preview | null;
  platform?: Platform;
  t?: Translate;
}) {
  const links = preview?.links ?? [];
  const main = links.find((l) => l.kind !== "manage");
  const thumb = preview?.thumbnailUrl;
  if (!links.length && !thumb) return <>{name}</>;
  const several = links.filter((l) => l.kind === "video").length > 1;
  return (
    <div className="tt-ad">
      {thumb &&
        (main ? (
          <a className="tt-ad-thumb" href={main.url} target="_blank" rel="noopener noreferrer" title={t(LABEL[main.kind as Exclude<AdPreviewKind, "manage">])}>
            <img src={thumb} alt="" width={64} height={36} loading="lazy" referrerPolicy="no-referrer" />
            {main.kind === "video" && <span className="tt-ad-play" aria-hidden>▶</span>}
          </a>
        ) : (
          <span className="tt-ad-thumb">
            <img src={thumb} alt="" width={64} height={36} loading="lazy" referrerPolicy="no-referrer" />
          </span>
        ))}
      <div>
        {name}
        {links.length > 0 && (
          <div className="tt-ad-links">
            {links.map((l, i) => (
              <a key={`${l.kind}:${i}`} href={l.url} target="_blank" rel="noopener noreferrer">
                {l.kind === "manage"
                  ? t(platform ? MANAGE[platform] : "Open in the ad platform")
                  : several && l.kind === "video"
                    ? t("Video {n}", { n: i + 1 })
                    : t(LABEL[l.kind])}
                <span aria-hidden> ↗</span>
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
