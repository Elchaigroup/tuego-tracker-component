import { CITIES, COMPANY_SIZES, LABELS, QUALIFICATION_STATUSES, WORKFLOWS } from "@tuego/core";

export interface EnquiryFilterValues {
  /** Free-text search on name, company and email. */
  q?: string;
  from?: string;
  to?: string;
  campaign?: string;
  status?: string;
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
  /** Form action URL. The form submits with GET, so it works without client JavaScript. */
  action?: string;
}

/** A plain GET form: filters live in the URL, which keeps them shareable and framework-agnostic. */
export function EnquiryFilters({ values, campaigns, action = "" }: EnquiryFiltersProps) {
  return (
    <form method="get" action={action} className="tt-filters">
      <label>
        Search
        <input type="search" name="q" defaultValue={values.q ?? ""} placeholder="Name, company, email" />
      </label>
      <label>
        From
        <input type="date" name="from" defaultValue={values.from ?? ""} />
      </label>
      <label>
        To
        <input type="date" name="to" defaultValue={values.to ?? ""} />
      </label>
      <Select name="campaign" label="Campaign" value={values.campaign} options={campaigns.map((c) => [c, c])} extra={[["__none", "(no campaign)"]]} />
      <Select name="status" label="Status" value={values.status} options={QUALIFICATION_STATUSES.map((s) => [s, LABELS.status[s]])} />
      <Select name="city" label="City" value={values.city} options={CITIES.map((c) => [c, LABELS.city[c]])} />
      <Select name="size" label="Company size" value={values.size} options={COMPANY_SIZES.map((s) => [s, s])} />
      <Select name="workflow" label="Workflow" value={values.workflow} options={WORKFLOWS.map((w) => [w, LABELS.workflow[w]])} />
      <Select name="spam" label="Spam" value={values.spam} options={[["include", "Include spam"], ["only", "Spam only"]]} allLabel="Hide spam" />
      <Select name="test" label="Test records" value={values.test} options={[["include", "Include test"], ["only", "Test only"]]} allLabel="Hide test" />
      <div className="tt-filter-actions">
        <button type="submit" className="tt-button">
          Apply
        </button>
        <a href={action || "?"} className="tt-button tt-button-ghost">
          Reset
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
