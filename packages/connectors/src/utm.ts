/** utm_campaign and utm_content values an ad sends visitors with. */
export interface UtmTags {
  campaign: string[];
  content: string[];
}

/**
 * Read utm_campaign / utm_content from landing URLs, URL suffixes ("utm_source=x&utm_campaign=y") or Meta
 * url_tags. Values that are still platform macros ({campaignid}, {{campaign.id}}) are skipped: they resolve
 * to the platform ID, which the tracker already matches.
 */
export function utmFrom(...sources: (string | null | undefined)[]): UtmTags {
  const out: UtmTags = { campaign: [], content: [] };
  const add = (list: string[], v: string | null) => {
    const t = v?.trim();
    if (t && !/[{}]/.test(t) && !list.includes(t)) list.push(t);
  };
  for (const raw of sources) {
    if (!raw) continue;
    const noHash = raw.split("#")[0]!;
    const query = noHash.includes("?") ? noHash.slice(noHash.indexOf("?") + 1) : noHash.includes("=") ? noHash : "";
    if (!query) continue;
    const params = new URLSearchParams(query);
    add(out.campaign, params.get("utm_campaign"));
    add(out.content, params.get("utm_content"));
  }
  return out;
}

export function mergeUtm(...tags: UtmTags[]): UtmTags {
  return utmFrom(...tags.flatMap((t) => [...t.campaign.map((c) => `utm_campaign=${encodeURIComponent(c)}`), ...t.content.map((c) => `utm_content=${encodeURIComponent(c)}`)]));
}
