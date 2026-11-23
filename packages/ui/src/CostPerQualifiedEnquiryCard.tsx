import { COST_PER_QUALIFIED_BENCHMARK_USD, costPerQualified, isOverBenchmark } from "@tuego/core";
import { cx, formatInt, formatMoney } from "./format";

export interface CostPerQualifiedEnquiryCardProps {
  spend: number;
  qualifiedContacts: number;
  benchmark?: number;
  currency?: string;
  label?: string;
}

/** Cost per qualified enquiry = spend ÷ unique qualified contacts, against the benchmark. */
export function CostPerQualifiedEnquiryCard({
  spend,
  qualifiedContacts,
  benchmark = COST_PER_QUALIFIED_BENCHMARK_USD,
  currency = "USD",
  label = "Cost per qualified enquiry",
}: CostPerQualifiedEnquiryCardProps) {
  const cpq = costPerQualified(spend, qualifiedContacts);
  const over = isOverBenchmark(spend, qualifiedContacts, benchmark);
  return (
    <section className={cx("tt-card", "tt-kpi", over && "tt-kpi-over")} aria-live="polite">
      <div className="tt-kpi-label">{label}</div>
      <div className="tt-kpi-value">{cpq === null ? "No qualified contacts yet" : formatMoney(cpq, currency)}</div>
      <div className="tt-sub">
        {formatMoney(spend, currency)} spend ÷ {formatInt(qualifiedContacts)} unique qualified contact{qualifiedContacts === 1 ? "" : "s"}
      </div>
      <div className={cx("tt-kpi-bench", over ? "tt-text-over" : "tt-text-ok")}>
        {over ? "Above" : "Within"} the {formatMoney(benchmark, currency)} benchmark
      </div>
    </section>
  );
}

export function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <section className="tt-card tt-kpi">
      <div className="tt-kpi-label">{label}</div>
      <div className="tt-kpi-value">{value}</div>
      {hint && <div className="tt-sub">{hint}</div>}
    </section>
  );
}
