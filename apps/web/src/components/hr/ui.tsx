import type { ReactNode } from "react";
import { APPLICANT_STATUS_LABEL, JOB_STATUS_LABEL, type ApplicantStatus, type JobStatus } from "@/lib/hr";

// Building blocks of the HR look: the green header art, white cards, light numerals, pills and thin line charts.

const ICONS = {
  shield: "M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM12 3v18M5 11h14",
  clock: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l2.5 2M10 2h4",
  bag: "M4 8h16v11H4zM9 8V5h6v3M4 13h16",
  user: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.5 20c1-4 4-5.5 7.5-5.5s6.5 1.500 7.500 5.5",
  users: "M9 5a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zM3 19c.6-3.500 3-5 6-5s5.400 1.500 6 5M16 5.500a3 3 0 0 1 0 6M17.500 14.500c2 .6 3 2 3.500 4.500",
  plus: "M12 5v14M5 12h14",
  gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100",
  globe: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM4 12h16M12 4c4 4.500 4 11.500 0 16M12 4c-4 4.500-4 11.500 0 16",
  list: "M5 7h14M5 12h14M5 17h9",
  link: "M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1",
  chart: "M5 19V10M12 19V5M19 19v-6",
  file: "M7 3h7l4 4v14H7zM14 3v4h4M10 13h5M10 17h5",
  check: "M5 12.500l4.500 4.500L19 7.500",
  pin: "M12 3a6 6 0 0 0-6 6c0 4.500 6 12 6 12s6-7.500 6-12a6 6 0 0 0-6-6zM12 7.500a1.800 1.800 0 1 0 0 3.600 1.800 1.800 0 0 0 0-3.600z",
  arrow: "M6 12h12M13 7l5 5-5 5",
  mega: "M4 10v4h3l9 4V6l-9 4zM19 10v4",
  note: "M5 4h14v12l-4 4H5zM9 9h6M9 13h4",
} as const;
export type HrIconName = keyof typeof ICONS;

export function HrIcon({ name, size = 16 }: { name: HrIconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

/** Header artwork: black to TUEGO blue, with a comb of dark blades stepping down from the left. */
export function HeroArt({ id = "ha" }: { id?: string }) {
  const W = 900;
  const H = 172;
  const step = 20;
  // Blade n's tip height: above the frame on the left, at the floor by the right-hand end.
  const blades = Array.from({ length: 24 }, (_, i) => {
    const x = 60 + i * step;
    const tip = Math.max(-260, 13.500 * (i - 9.500) * (1 + (i - 9.500) * 0.012));
    return { x, tip };
  }).filter((b) => b.tip < H);
  return (
    <svg className="hr-art" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" x2="1">
          <stop offset="0" stopColor="#020308" />
          <stop offset=".2" stopColor="#0a1833" />
          <stop offset=".34" stopColor="#234788" />
          <stop offset=".46" stopColor="#3f6dc0" />
          <stop offset=".56" stopColor="#7ea3e4" />
          <stop offset=".66" stopColor="#335fb0" />
          <stop offset=".78" stopColor="#122a58" />
          <stop offset=".9" stopColor="#040a17" />
          <stop offset="1" stopColor="#000" />
        </linearGradient>
        <radialGradient id={`${id}-glow`} cx=".5" cy="1" r=".42">
          <stop offset="0" stopColor="#c4d8fb" stopOpacity=".75" />
          <stop offset="1" stopColor="#8fb0e8" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-blade`} x1="0" x2="1">
          <stop offset="0" stopColor="#020a1d" />
          <stop offset=".55" stopColor="#0c2452" />
          <stop offset="1" stopColor="#2c5aa8" />
        </linearGradient>
        <linearGradient id={`${id}-dark`} x1="0" x2="1">
          <stop offset="0" stopColor="#000" />
          <stop offset=".2" stopColor="#000" stopOpacity=".86" />
          <stop offset=".34" stopColor="#000" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${id}-rib`} x1="0" x2="1">
          <stop offset="0" stopColor="#a9c3ee" stopOpacity=".28" />
          <stop offset=".25" stopColor="#4f74b8" stopOpacity=".1" />
          <stop offset="1" stopColor="#000" stopOpacity=".3" />
        </linearGradient>
      </defs>
      <rect width={W} height={H} fill={`url(#${id}-sky)`} />
      <rect width={W} height={H} fill={`url(#${id}-glow)`} />
      {blades.map((b) => (
        <path key={b.x} d={`M${b.x} ${b.tip} C ${b.x + 3} ${b.tip + 40}, ${b.x + 13} ${b.tip + 78}, ${b.x + step + 1} ${b.tip + 118} L ${b.x + step + 1} 400 L ${b.x} 400 Z`} fill={`url(#${id}-blade)`} />
      ))}
      <rect width={W} height={H} fill={`url(#${id}-dark)`} />
      {Array.from({ length: 12 }, (_, i) => (
        <rect key={i} x={i * step} y="0" width={step} height={H} fill={`url(#${id}-rib)`} opacity={0.35 + i * 0.05} />
      ))}
    </svg>
  );
}

export function Card({ icon, title, right, children, className = "" }: { icon?: HrIconName; title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`hr-card ${className}`}>
      {title && (
        <header className="hr-card-head">
          {icon && (
            <span className="hr-ic">
              <HrIcon name={icon} size={14} />
            </span>
          )}
          <h2>{title}</h2>
          {right && <div className="hr-card-right">{right}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export const Chip = ({ children }: { children: ReactNode }) => <span className="hr-chip">{children}</span>;

/** "+14%" against an earlier figure; "new" when there was nothing before. */
export function change(now: number, before: number): string {
  if (before === 0) return now === 0 ? "0%" : "new";
  const p = Math.round(((now - before) / before) * 100);
  return `${p > 0 ? "+" : ""}${p}%`;
}

export const StatusPill = ({ status }: { status: ApplicantStatus }) => <span className={`hr-tag hr-tag-${status}`}>{APPLICANT_STATUS_LABEL[status]}</span>;
export const JobPill = ({ status }: { status: JobStatus }) => <span className={`hr-tag hr-job-${status}`}>{JOB_STATUS_LABEL[status]}</span>;

const TINTS = ["#dcefc4", "#cfe3f7", "#e7e2f6", "#fbe3d2", "#d9efe9", "#f3e6b8"];
export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  const letters = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
  const tint = TINTS[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % TINTS.length];
  return (
    <span className="hr-avatar" style={{ width: size, height: size, background: tint, fontSize: size * 0.36 }} aria-hidden="true">
      {letters}
    </span>
  );
}

const DOTS: Record<string, string[]> = {
  "0": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "00100", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
};
/** Dot-matrix number, as at the end of the applications chart. */
export function DotNumber({ value, dot = 3.600 }: { value: number; dot?: number }) {
  const chars = String(value).split("");
  return (
    <svg width={(chars.length * 6 - 1) * dot} height={7 * dot} aria-hidden="true">
      {chars.flatMap((c, k) => (DOTS[c] ?? []).flatMap((r, y) => [...r].map((on, x) => (on === "1" ? <rect key={`${k}-${y}-${x}`} x={(k * 6 + x) * dot} y={y * dot} width={dot * 0.8} height={dot * 0.8} fill="#111" /> : null))))}
    </svg>
  );
}

/** Smooth path through points. */
export function curve(pts: [number, number][]): string {
  return pts.map(([x, y], i) => {
    if (i === 0) return `M${x} ${y}`;
    const [px, py] = pts[i - 1]!;
    const mx = (px + x) / 2;
    return `C${mx} ${py} ${mx} ${y} ${x} ${y}`;
  }).join(" ");
}

/** Thin two-line chart. The main series is drawn in `color`, the comparison in grey. */
export function LineChart({ now, before, labels, color = "#111", label, height = 150, end }: { now: number[]; before: number[]; labels: { at: number; text: string; strong?: boolean }[]; color?: string; label: string; height?: number; end?: ReactNode }) {
  const W = 400;
  const max = Math.max(4, ...now, ...before);
  const x = (i: number) => (now.length < 2 ? 0 : (i / (now.length - 1)) * W);
  const y = (v: number) => height - 12 - (v / max) * (height - 30);
  const path = (v: number[]) => curve(v.map((n, i) => [x(i), y(n)]));
  return (
    <div className="hr-chart">
      <div className="hr-plot" style={{ height }}>
        <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" role="img" aria-label={label}>
          {[0.5, 1].map((f) => (
            <line key={f} x1="0" x2={W} y1={y(max * f)} y2={y(max * f)} className="hr-grid" />
          ))}
          {labels.map((l) => (
            <line key={l.at} x1={x(l.at)} x2={x(l.at)} y1="0" y2={height} className="hr-vgrid" />
          ))}
          <path d={path(before)} className="hr-line hr-line-old" />
          <path d={path(now)} className="hr-line" style={{ stroke: color }} />
        </svg>
        <span className="hr-dot" style={{ top: y(now.at(-1) ?? 0), background: color }} />
        {end && <div className="hr-end" style={{ top: y(now.at(-1) ?? 0) }}>{end}</div>}
        <span className="hr-y" style={{ top: y(max) }}>{Math.round(max).toLocaleString("en-GB")}</span>
        <span className="hr-y" style={{ top: y(0) }}>0</span>
      </div>
      <div className="hr-x">
        {labels.map((l) => (
          <span key={l.at} style={{ left: `${(x(l.at) / W) * 100}%` }} className={l.strong ? "strong" : undefined}>
            {l.text}
          </span>
        ))}
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="hr-empty">{children}</p>;
}
