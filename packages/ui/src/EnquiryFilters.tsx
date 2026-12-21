import { CITIES, COMPANY_SIZES, FOLLOW_UP_STATES, LABELS, QUALIFICATION_STATUSES, WORKFLOWS, type EnquiryForm } from "@tuego/core";
import { englishT, type Translate } from "./i18n";
import { DateRangeInputs } from "./DateRangeInputs";

export interface EnquiryFilterValues {
  /** Free-text search on name, company and email. */
  q?: string;
  from?: string;
  to?: string;
  campaign?: string;
  form?: EnquiryForm;
  status?: string;
  followUp?: string;
  city?: string;
  size?: string;
  workflow?: string;
  spam?: string;
  test?: string;
}

export interface EnquiryFiltersProps {
  values: EnquiryFilterValues;
  /** utm_campaign values to offer. */
  campaigns: string[];
  forms?: readonly EnquiryForm[];
  /** Form action URL. The form submits with GET, so it works without client JavaScript. */
  action?: string;
  /** Today's date (YYYY-MM-DD) in the reporting time zone: the latest "From" date. */
  today: string;
  t?: Translate;
}

/** A plain GET form: filters live in the URL, which keeps them shareable and framework-agnostic. */
export function EnquiryFilters({ values, campaigns, forms, action = "", today, t = englishT }: EnquiryFiltersProps) {
  return (
    <form method="get" action={action} className="tt-filters">
      <label>
        {t("Search")}
        <input type="search" name="q" defaultValue={values.q ?? ""} placeholder={t("Name, company, email")} />
      </label>
      <DateRangeInputs from={values.from} to={values.to} today={today} fromLabel={t("From")} toLabel={t("To")} labelled />
      <Select name="campaign" label={t("Campaign")} value={values.campaign} options={campaigns.map((c) => [c, c])} extra={[["__none", t("(no campaign)")]]} allLabel={t("All")} />
      {forms && <Select name="form" label={t("Request type")} value={values.form} options={forms.map((f) => [f, t(LABELS.form[f])])} allLabel={t("All")} />}
      <Select name="status" label={t("Status")} value={values.status} options={QUALIFICATION_STATUSES.map((s) => [s, t(LABELS.status[s])])} allLabel={t("All")} />
      <Select name="followUp" label={t("Follow-up")} value={values.followUp} options={FOLLOW_UP_STATES.map((s) => [s, t(LABELS.followUp[s])])} allLabel={t("All")} />
      <Select name="city" label={t("City")} value={values.city} options={CITIES.map((c) => [c, t(LABELS.city[c])])} allLabel={t("All")} />
      <Select name="size" label={t("Company size")} value={values.size} options={COMPANY_SIZES.map((s) => [s, s])} allLabel={t("All")} />
      <Select name="workflow" label={t("Workflow")} value={values.workflow} options={WORKFLOWS.map((w) => [w, t(LABELS.workflow[w])])} allLabel={t("All")} />
      <Select name="spam" label={t("Spam")} value={values.spam} options={[["include", t("Include spam")], ["only", t("Spam only")]]} allLabel={t("Hide spam")} />
      <Select name="test" label={t("Test records")} value={values.test} options={[["include", t("Include test")], ["only", t("Test only")]]} allLabel={t("Hide test")} />
      <div className="tt-filter-actions">
        <button type="submit" className="tt-button">
          {t("Apply")}
        </button>
        <a href={action || "?"} className="tt-button tt-button-ghost">
          {t("Reset")}
        </a>
      </div>
    </form>
  );
}

function Select({
  name,
  label,
  value,
  options,
  extra = [],
  allLabel = "All",
}: {
  name: string;
  label: string;
  value?: string;
  options: [string, string][];
  extra?: [string, string][];
  allLabel?: string;
}) {
  return (
    <label>
      {label}
      <select name={name} defaultValue={value ?? ""}>
        <option value="">{allLabel}</option>
        {[...options, ...extra].map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}
