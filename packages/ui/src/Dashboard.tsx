import type { ReactNode } from "react";
import { LABELS, formatRequest, isGpuRequest, type City, type CompanySize, type EnquiryDetails, type QualificationStatus, type Workflow } from "@tuego/core";
import { cx, formatDubaiDateTime, formatInt } from "./format";
import { englishT, type Translate } from "./i18n";
import { CampaignStatusBadge, StatusBadge } from "./StatusBadge";

// Layout pieces for an analytics dashboard: sidebar, KPI strip, trend chart, lead list, source cards.
// All data comes through props; links render through an optional renderLink so any router works.

type LinkRenderer = (href: string, children: ReactNode, className?: string) => ReactNode;
const defaultLink: LinkRenderer = (href, children, className) => (
  <a href={href} className={className}>
    {children}
  </a>
);

// ---------- Icons (stroke, 18px) ----------

const PATHS = {
  overview: "M4 5h7v6H4zM13 5h7v3h-7zM13 10h7v9h-7zM4 13h7v6H4z",
  enquiries: "M4 6h16M4 12h16M4 18h10",
  ads: "M4 13V8l11-4v16L4 16v-3zm11-5h3a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-3M7 16l1 4h3l-1-3.5",
  sources: "M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6",
  settings: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4",
  globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9z",
  arrow: "M7 17 17 7M9 7h8v8",
  chevron: "m9 6 6 6-6 6",
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

// ---------- Top navigation ----------

/** TUEGO mark: an ink ring with a notch, and a brand-blue dot sitting in it. Ring follows the text colour, the dot is the brand blue. */
export function BrandLogo({ size = 32 }: { size?: number }) {
  return (
    <svg className="tt-brand-logo" width={size} height={size} viewBox="100 100 824 824" aria-hidden="true">
      <defs>
        <mask id="tt-logo-notch" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">
          <rect width="1024" height="1024" fill="#fff" />
          <circle cx="733" cy="290" r="170" fill="#000" />
        </mask>
      </defs>
      <path
        mask="url(#tt-logo-notch)"
        fill="currentColor"
        fillRule="evenodd"
        d="M512 120a392 392 0 1 0 0 784 392 392 0 0 0 0-784zm0 156a235 235 0 1 1 0 470 235 235 0 0 1 0-470z"
      />
      <circle cx="733" cy="290" r="133" fill="var(--tt-accent, #3f6dc0)" />
    </svg>
  );
}

/** Framed-window header: brand on the left, pill navigation in the middle, actions on the right. */
export function TopNav({
  brand,
  logo,
  items,
  actions,
  renderLink = defaultLink,
}: {
  brand: ReactNode;
  /** Replaces the TUEGO mark, e.g. for another brand. */
  logo?: ReactNode;
  items: NavItem[];
  actions?: ReactNode;
  renderLink?: LinkRenderer;
}) {
  return (
    <header className="tt-topbar">
      <div className="tt-brand">
        {logo ?? <BrandLogo />}
        {brand}
      </div>
      <nav className="tt-topnav" aria-label="Main">
        {items.map((item) => (
          <span key={item.href}>{renderLink(item.href, item.label, cx("tt-topnav-item", item.active && "tt-nav-active"))}</span>
        ))}
      </nav>
      <div className="tt-topbar-actions">{actions}</div>
    </header>
  );
}

// ---------- Sidebar ----------

export interface NavItem {
  href: string;
  label: string;
  icon?: IconName;
  active?: boolean;
  children?: { href: string; label: string; active?: boolean; note?: string }[];
}

export function Sidebar({ brand, items, footer, renderLink = defaultLink }: { brand: ReactNode; items: NavItem[]; footer?: ReactNode; renderLink?: LinkRenderer }) {
  return (
    <aside className="tt-sidebar">
      <div className="tt-brand">
        <span className="tt-brand-mark">
          <Icon name="globe" size={20} />
        </span>
        {brand}
      </div>
      <nav className="tt-nav" aria-label="Main">
        {items.map((item) => (
          <div key={item.href}>
            {renderLink(
              item.href,
              <>
                {item.icon && <Icon name={item.icon} />}
                <span>{item.label}</span>
              </>,
              cx("tt-nav-item", item.active && "tt-nav-active"),
            )}
            {item.children && (
              <div className="tt-nav-sub">
                {item.children.map((c) => (
                  <div key={c.href + c.label}>
                    {renderLink(
                      c.href,
                      <>
                        <span>{c.label}</span>
                        {c.note && <span className="tt-nav-note">{c.note}</span>}
                      </>,
                      cx("tt-nav-subitem", c.active && "tt-nav-active"),
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </nav>
      {footer && <div className="tt-sidebar-foot">{footer}</div>}
    </aside>
  );
}

// ---------- Deltas and KPI strip ----------

/** Percentage change, null when there is no baseline. */
export function pctChange(current: number | null, previous: number | null): number | null {
  if (current == null || previous == null || previous === 0) return null;
  return (current - previous) / Math.abs(previous);
}

/**
 * The change shown on a card: a percentage; or, when there was nothing before and there is something now (a brand or
 * platform that has just started), the amount added, since a percentage of nothing can't be given; or null when
 * neither period has anything.
 */
export type Change = number | { added: string } | null;

export function changeOf(current: number | null, previous: number | null, format: (v: number) => string = formatInt): Change {
  if (current != null && previous === 0 && current > 0) return { added: `+${format(current)}` };
  return pctChange(current, previous);
}

export function Delta({ value, lowerIsBetter = false, t = englishT }: { value: Change; lowerIsBetter?: boolean; t?: Translate }) {
  if (value != null && typeof value === "object") {
    return (
      // Coloured like any increase (green, or red for a cost); the amount added, as nothing came before it.
      <span className={cx("tt-delta", lowerIsBetter ? "tt-delta-down" : "tt-delta-up")} title={t("Nothing in the period before, so this is the amount added rather than a percentage")}>
        <span aria-hidden="true">↑</span>
        {value.added}
      </span>
    );
  }
  if (value == null || !Number.isFinite(value)) return <span className="tt-delta tt-delta-flat">—</span>;
  const good = lowerIsBetter ? value < 0 : value > 0;
  const flat = Math.abs(value) < 0.0005;
  return (
    <span className={cx("tt-delta", flat ? "tt-delta-flat" : good ? "tt-delta-up" : "tt-delta-down")}>
      {!flat && <span aria-hidden="true">{value > 0 ? "↑" : "↓"}</span>}
      {Math.abs(value * 100).toFixed(1)}%
    </span>
  );
}

export interface Kpi {
  label: string;
  value: string;
  change?: Change;
  lowerIsBetter?: boolean;
  /** Highlight the cell, e.g. cost above benchmark. */
  alert?: boolean;
  hint?: string;
}

export function KpiStrip({ items, caption, t = englishT }: { items: Kpi[]; caption?: string; t?: Translate }) {
  const desktopColumns = items.length > 8 ? 6 : items.length;
  return (
    <section className="tt-card tt-kpis" aria-label={t("Key figures")} style={{ ["--n" as string]: desktopColumns }}>
      {items.map((k) => (
        <div key={k.label} className={cx("tt-kpi-cell", k.alert && "tt-kpi-alert")} title={k.hint}>
          <div className="tt-kpi-cell-label">{k.label}</div>
          <div className="tt-kpi-cell-row">
            <span className="tt-kpi-cell-value" style={{ ["--chars" as string]: Math.max(6, k.value.length) }}>
              {k.value}
            </span>
            {k.change !== undefined && <Delta value={k.change} lowerIsBetter={k.lowerIsBetter} t={t} />}
          </div>
          {k.hint && <div className="tt-kpi-cell-hint">{k.hint}</div>}
        </div>
      ))}
      {caption && <div className="tt-kpis-caption">{caption}</div>}
    </section>
  );
}

// ---------- Trend chart ----------

export interface TrendSeries {
  key: string;
  label: string;
  /** One value per date in `dates`. */
  values: number[];
  format?: (v: number) => string;
  /** CSS color, defaults to the series palette. */
  color?: string;
}

const SERIES_COLORS = ["var(--tt-deep)", "var(--tt-series-2)", "var(--tt-series-3)"];

/**
 * Lines for several daily series, each scaled to its own maximum so shapes compare on one chart
 * (spend in dollars next to sessions next to enquiries). Hover a point for exact values.
 */
export function TrendChart({
  title,
  dates,
  series,
  height = 220,
  t = englishT,
}: {
  title: string;
  dates: string[];
  series: TrendSeries[];
  height?: number;
  t?: Translate;
}) {
  const W = 800;
  const H = height;
  const padX = 8;
  const padTop = 12;
  const padBottom = 26;
  const n = dates.length;
  const x = (i: number) => padX + (n <= 1 ? (W - 2 * padX) / 2 : (i * (W - 2 * padX)) / (n - 1));
  const plotH = H - padTop - padBottom;
  const fmtDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const tickIdx = n <= 1 ? [0] : [0, Math.round((n - 1) / 3), Math.round((2 * (n - 1)) / 3), n - 1];
  const empty = n === 0 || series.every((s) => s.values.every((v) => !v));
  return (
    <section className="tt-card tt-trend">
      <header className="tt-trend-head">
        <h3 className="tt-h3">{title}</h3>
        <ul className="tt-legend">
          {series.map((s, i) => (
            <li key={s.key}>
              <span className="tt-legend-dot" style={{ borderColor: s.color ?? SERIES_COLORS[i % 3] }} />
              {s.label}
            </li>
          ))}
        </ul>
      </header>
      {empty ? (
        <p className="tt-empty">{t("No activity in this period yet.")}</p>
      ) : (
        <svg className="tt-trend-svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={t("{title}: {series} by day", { title, series: series.map((s) => s.label).join(", ") })}>
          {[0, 0.25, 0.5, 0.75, 1].map((f) => (
            <line key={f} x1={0} x2={W} y1={padTop + plotH * f} y2={padTop + plotH * f} className="tt-grid" />
          ))}
          {series.map((s, si) => {
            const max = Math.max(...s.values, 0) || 1;
            const y = (v: number) => padTop + plotH - (v / max) * plotH;
            const d = s.values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
            const color = s.color ?? SERIES_COLORS[si % 3];
            return (
              <g key={s.key}>
                <path d={d} fill="none" stroke={color} strokeWidth={si === 0 ? 2.2 : 1.6} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
                {s.values.map((v, i) => (
                  <circle key={i} cx={x(i)} cy={y(v)} r={6} fill="transparent" className="tt-hit">
                    <title>{`${fmtDate(dates[i]!)} · ${s.label}: ${s.format ? s.format(v) : formatInt(v)}`}</title>
                  </circle>
                ))}
              </g>
            );
          })}
          {tickIdx.map((i) => (
            <text key={i} x={x(i)} y={H - 6} className="tt-axis" textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}>
              {fmtDate(dates[i]!)}
            </text>
          ))}
        </svg>
      )}
    </section>
  );
}

// ---------- Ring and bars ----------

export function Ring({ value, label, size = 64 }: { value: number | null; label?: string; size?: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const v = value == null ? 0 : Math.max(0, Math.min(1, value));
  return (
    <div className="tt-ring" style={{ width: size, height: size }}>
      <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
        <circle cx="32" cy="32" r={r} className="tt-ring-track" />
        <circle cx="32" cy="32" r={r} className="tt-ring-value" strokeDasharray={`${v * c} ${c}`} transform="rotate(-90 32 32)" />
      </svg>
      <div className="tt-ring-text">
        <strong>{value == null ? "—" : `${Math.round(v * 100)}%`}</strong>
        {label && <span>{label}</span>}
      </div>
    </div>
  );
}

export function Bars({ values, labels, format = formatInt }: { values: number[]; labels?: string[]; format?: (v: number) => string }) {
  const max = Math.max(...values, 0) || 1;
  return (
    <div className="tt-bars" role="img" aria-label="Daily values">
      {values.map((v, i) => (
        <div key={i} className="tt-bar-col" title={`${labels?.[i] ?? ""} ${format(v)}`.trim()}>
          <div className="tt-bar" style={{ height: `${Math.max(4, (v / max) * 100)}%` }} />
        </div>
      ))}
    </div>
  );
}

// ---------- Funnel, channel bars and benchmark tracker ----------

export interface FunnelStep {
  label: string;
  value: number;
  /** Shown above the column: the share of the previous step that reached this one. */
  display?: string;
  format?: (v: number) => string;
}

/** Impressions → clicks → sessions → enquiries → qualified. Each column fills by the share that made it from the step before. */
export function FunnelChart({ steps, t = englishT }: { steps: FunnelStep[]; t?: Translate }) {
  const pct = (i: number) => {
    const prev = steps[i - 1]?.value ?? 0;
    return i === 0 || prev <= 0 ? null : Math.min(1, steps[i]!.value / prev);
  };
  return (
    <div role="img" aria-label={t("Funnel: {steps}", { steps: steps.map((s) => `${s.label} ${formatInt(s.value)}`).join(", ") })}>
      <div className="tt-funnel" style={{ ["--cols" as string]: steps.length }}>
        {steps.map((s, i) => {
          const p = pct(i);
          const fill = i === 0 ? 100 : Math.max(4, Math.round((p ?? 0) * 100));
          return (
            <div key={s.label} className="tt-funnel-col">
              {i > 0 && (
                <span className="tt-funnel-chip" style={{ bottom: `calc(${fill}% + 6px)` }}>
                  {p == null ? "—" : `${(p * 100).toFixed(p < 0.1 ? 1 : 0)}%`}
                </span>
              )}
              <div className="tt-funnel-fill" style={{ height: `${fill}%` }} />
            </div>
          );
        })}
      </div>
      <div className="tt-funnel-labels" style={{ ["--cols" as string]: steps.length }}>
        {steps.map((s) => (
          <div key={s.label}>
            <strong>{(s.format ?? formatInt)(s.value)}</strong>
            {s.label}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Horizontal bars, the largest highlighted. */
export function ChannelBars({
  rows,
  empty,
  t = englishT,
}: {
  rows: { label: string; value: number; display: string }[];
  empty?: string;
  t?: Translate;
}) {
  const max = Math.max(...rows.map((r) => r.value), 0);
  if (rows.length === 0 || max <= 0) return <p className="tt-empty">{empty ?? t("No spend in this period.")}</p>;
  return (
    <div className="tt-channels">
      {rows.map((r) => (
        <div key={r.label} className={cx("tt-channel-row", r.value === max && "tt-top")}>
          <div className="tt-channel-top">
            <span>{r.label}</span>
            <span>{r.display}</span>
          </div>
          <div className="tt-channel-track">
            <div className="tt-channel-fill" style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export type GoalState = "ok" | "risk" | "off";

export interface GoalRow {
  label: string;
  state: GoalState;
  /** Where the row stands against its target, 0 to 1+ (spend or cost relative to the benchmark). */
  progress: number;
  current: string;
  target: string;
}

/** On track / at risk / off track tiles with a progress bar per row. */
export function BenchmarkTracker({
  counts,
  rows,
  empty,
  t = englishT,
}: {
  counts: Record<GoalState, number>;
  rows: GoalRow[];
  empty?: string;
  t?: Translate;
}) {
  const total = counts.ok + counts.risk + counts.off;
  const share = (n: number) => (total ? `${Math.round((n / total) * 100)}%` : "—");
  return (
    <div>
      <div className="tt-tiles">
        <div className="tt-tile tt-tile-ok">
          <span>{t("On track")}</span>
          <strong>{share(counts.ok)}</strong>
        </div>
        <div className="tt-tile tt-tile-risk">
          <span>{t("At risk")}</span>
          <strong>{share(counts.risk)}</strong>
        </div>
        <div className="tt-tile tt-tile-off">
          <span>{t("Off track")}</span>
          <strong>{share(counts.off)}</strong>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="tt-empty">{empty ?? t("No campaign has spent yet.")}</p>
      ) : (
        <div className="tt-goals">
          {rows.map((r) => (
            <div key={r.label}>
              <div className="tt-goal-top">
                <span>{r.label}</span>
              </div>
              <div className={cx("tt-goal-bar", r.state === "off" && "tt-goal-off", r.state === "risk" && "tt-goal-risk")}>
                <span style={{ width: `${Math.max(3, Math.min(100, r.progress * 100))}%` }} />
              </div>
              <div className="tt-goal-meta">
                <span>{r.current}</span>
                <span>{r.target}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- Source card (one per platform) ----------

export interface SourceCardProps {
  title: string;
  badge?: ReactNode;
  headline: { label: string; value: string; change?: Change; lowerIsBetter?: boolean };
  ring?: { value: number | null; label: string; caption: string };
  stats: { label: string; value: string; change?: Change; lowerIsBetter?: boolean }[];
  bars?: { title: string; values: number[]; labels?: string[]; format?: (v: number) => string };
  empty?: string;
  /** All text arrives through props; accepted so every card shares one contract. */
  t?: Translate;
}

export function SourceCard(p: SourceCardProps) {
  return (
    <section className="tt-card tt-source">
      <header className="tt-source-head">
        <h3 className="tt-h3">{p.title}</h3>
        {p.badge}
      </header>
      {p.empty ? (
        <p className="tt-empty">{p.empty}</p>
      ) : (
        <>
          <div className="tt-source-top">
            <div className="tt-source-headline">
              <div className="tt-sub">{p.headline.label}</div>
              <div className="tt-source-value">
                {p.headline.value} {p.headline.change !== undefined && <Delta value={p.headline.change} lowerIsBetter={p.headline.lowerIsBetter} t={p.t} />}
              </div>
            </div>
            {p.ring && (
              <div className="tt-source-ring">
                <Ring value={p.ring.value} label={p.ring.label} />
                <div className="tt-sub">{p.ring.caption}</div>
              </div>
            )}
          </div>
          <dl className="tt-source-stats">
            {p.stats.map((s) => (
              <div key={s.label}>
                <dt>{s.label}</dt>
                <dd>
                  {s.value}
                  {s.change !== undefined && <Delta value={s.change} lowerIsBetter={s.lowerIsBetter} t={p.t} />}
                </dd>
              </div>
            ))}
          </dl>
          {p.bars && p.bars.values.length > 0 && (
            <div className="tt-source-bars">
              <div className="tt-sub">{p.bars.title}</div>
              <Bars values={p.bars.values} labels={p.bars.labels} format={p.bars.format} />
            </div>
          )}
        </>
      )}
    </section>
  );
}

// ---------- Lead list with expandable rows ----------

export interface LeadItem {
  id: string;
  submittedAt: string;
  fullName: string;
  company: string;
  role: string | null;
  workEmail: string;
  city: City | null;
  companySize: CompanySize | null;
  workflow: Workflow | null;
  /** The GPU capacity request (Center AI Vision form); null or omitted for walkthroughs. */
  details?: EnquiryDetails | null;
  improve?: string | null;
  utmSource: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  status: QualificationStatus;
  reviewer: string | null;
  reason: string | null;
  agreedNextStep: string | null;
  repeatContact: boolean;
  sample?: boolean;
  /** The synced campaign this lead's utm_campaign matched, with its platform status. */
  campaign?: { name: string; status: string | null } | null;
}

export interface LeadTab {
  key: string;
  label: string;
  href: string;
  count?: number;
  active?: boolean;
}

/** Recent enquiries; each row opens in place to show the details and a link to the review. */
export function LeadQualityList({
  tabs,
  leads,
  reviewHref,
  allHref,
  renderLink = defaultLink,
  t = englishT,
}: {
  tabs: LeadTab[];
  leads: LeadItem[];
  reviewHref: (lead: LeadItem) => string;
  allHref?: string;
  renderLink?: LinkRenderer;
  t?: Translate;
}) {
  return (
    <section className="tt-card tt-leads">
      <header className="tt-leads-head">
        <nav className="tt-tabs" aria-label={t("Lead filters")}>
          {tabs.map((tab) => (
            <span key={tab.key}>
              {renderLink(
                tab.href,
                <>
                  {tab.label}
                  {tab.count != null && <span className="tt-tab-count">{tab.count}</span>}
                </>,
                cx("tt-tab", tab.active && "tt-tab-active"),
              )}
            </span>
          ))}
        </nav>
        {allHref && renderLink(allHref, <>{t("All enquiries")} →</>, "tt-link-quiet")}
      </header>
      {leads.length === 0 ? (
        <p className="tt-empty">{t("Nothing here for this period.")}</p>
      ) : (
        <div className="tt-lead-rows">
          <div className="tt-lead-row tt-lead-colhead" aria-hidden="true">
            <span>{t("Date")}</span>
            <span>{t("Company")}</span>
            <span>{t("Email")}</span>
            <span>{t("Source")}</span>
            <span>{t("Status")}</span>
            <span>{t("City")}</span>
          </div>
          {leads.map((l) => (
            <details key={l.id} className="tt-lead">
              <summary className="tt-lead-row">
                <time dateTime={l.submittedAt}>{formatDubaiDateTime(l.submittedAt)}</time>
                <span>
                  <strong>{l.company}</strong>
                  {l.repeatContact && <span className="tt-tag">{t("Repeat")}</span>}
                  {l.sample && <span className="tt-tag">{t("Sample")}</span>}
                </span>
                <span className="tt-ellipsis tt-sub">{l.workEmail}</span>
                <span>
                  <span className="tt-src">{sourceLabel(l.utmSource, l.utmCampaign, t)}</span>
                  {l.campaign && <CampaignStatusBadge status={l.campaign.status} t={t} />}
                </span>
                <span>
                  <StatusBadge status={l.status} t={t} />
                </span>
                <span>{l.city ? t(LABELS.city[l.city]) : l.details ? t(isGpuRequest(l.details) ? LABELS.orgType[l.details.org_type] : LABELS.form[l.details.kind]) : "—"}</span>
              </summary>
              <div className="tt-lead-body">
                <dl className="tt-dl">
                  <dt>{t("Contact")}</dt>
                  <dd>{[l.fullName, l.role].filter(Boolean).join(" · ")}</dd>
                  {l.details ? (
                    <>
                      <dt>{t(isGpuRequest(l.details) ? "GPU request" : LABELS.form[l.details.kind])}</dt>
                      <dd>{formatRequest(l.details, t("from|start month"))}</dd>
                      {isGpuRequest(l.details) && (
                        <>
                          <dt>{t("Organisation type")}</dt>
                          <dd>{t(LABELS.orgType[l.details.org_type])}</dd>
                          {l.details.notes && (
                            <>
                              <dt>{t("Notes")}</dt>
                              <dd className="tt-prewrap">{l.details.notes}</dd>
                            </>
                          )}
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      <dt>{t("Company size")}</dt>
                      <dd>{l.companySize ?? "—"}</dd>
                      <dt>{t("Workflow")}</dt>
                      <dd>{l.workflow ? t(LABELS.workflow[l.workflow]) : "—"}</dd>
                    </>
                  )}
                  <dt>{t("Campaign")}</dt>
                  <dd>
                    {l.campaign && (
                      <>
                        {l.campaign.name} <CampaignStatusBadge status={l.campaign.status} t={t} />{" "}
                      </>
                    )}
                    {l.utmCampaign ?? t("(none)")}
                    {l.utmContent ? ` / ${l.utmContent}` : ""}
                  </dd>
                  {l.improve && (
                    <>
                      <dt>{t("Wants to improve")}</dt>
                      <dd className="tt-prewrap">{l.improve}</dd>
                    </>
                  )}
                  <dt>{t("Reviewer")}</dt>
                  <dd>{l.reviewer ?? t("Unassigned")}</dd>
                  {l.reason && (
                    <>
                      <dt>{t("Reason")}</dt>
                      <dd>{l.reason}</dd>
                    </>
                  )}
                  {l.agreedNextStep && (
                    <>
                      <dt>{t("Next step")}</dt>
                      <dd>{l.agreedNextStep}</dd>
                    </>
                  )}
                </dl>
                <div className="tt-actions">{renderLink(reviewHref(l), <>{l.status === "new" ? t("Review lead") : t("Open review")} ↗</>, "tt-button")}</div>
              </div>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}

function sourceLabel(source: string | null, campaign: string | null, t: Translate): string {
  if (!source && !campaign) return t("Direct");
  const s = (source ?? "").toLowerCase();
  if (s.includes("linkedin")) return "LinkedIn";
  if (s.includes("google")) return "Google";
  if (s.includes("meta") || s.includes("facebook") || s.includes("instagram")) return "Meta";
  return source ?? t("Tagged");
}
