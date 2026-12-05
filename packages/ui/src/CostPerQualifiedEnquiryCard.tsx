import { COST_PER_QUALIFIED_BENCHMARK_USD, costPerQualified, isOverBenchmark } from "@tuego/core";
import { cx, formatInt, formatMoney } from "./format";
import { englishT, type Translate } from "./i18n";

export interface CostPerQualifiedEnquiryCardProps {
  spend: number;
  qualifiedContacts: number;
  benchmark?: number;
  currency?: string;
  label?: string;
  t?: Translate;
}

/** Cost per qualified enquiry = spend ÷ unique qualified contacts, against the benchmark. */
export function CostPerQualifiedEnquiryCard({
  spend,
  qualifiedContacts,
  benchmark = COST_PER_QUALIFIED_BENCHMARK_USD,
  currency = "AED",
  label,
  t = englishT,
}: CostPerQualifiedEnquiryCardProps) {
  const cpq = costPerQualified(spend, qualifiedContacts);
  const over = isOverBenchmark(spend, qualifiedContacts, benchmark);
  return (
    <section className={cx("tt-card", "tt-kpi", over && "tt-kpi-over")} aria-live="polite">
      <div className="tt-kpi-label">{label ?? t("Cost per qualified enquiry")}</div>
      <div className="tt-kpi-value">{cpq === null ? t("No qualified contacts yet") : formatMoney(cpq, currency)}</div>
      <div className="tt-sub">
        {t(qualifiedContacts === 1 ? "{spend} spend ÷ {n} unique qualified contact" : "{spend} spend ÷ {n} unique qualified contacts", {
          spend: formatMoney(spend, currency),
          n: formatInt(qualifiedContacts),
        })}
      </div>
      <div className={cx("tt-kpi-bench", over ? "tt-text-over" : "tt-text-ok")}>
        {t(over ? "Above the {benchmark} benchmark" : "Within the {benchmark} benchmark", { benchmark: formatMoney(benchmark, currency) })}
      </div>
    </section>
  );
}

/** Every text here arrives through props already translated; `t` is accepted so all cards share one contract. */
export function StatCard({ label, value, hint }: { label: string; value: string; hint?: string; t?: Translate }) {
  return (
    <section className="tt-card tt-kpi">
      <div className="tt-kpi-label">{label}</div>
      <div className="tt-kpi-value">{value}</div>
      {hint && <div className="tt-sub">{hint}</div>}
    </section>
  );
}
