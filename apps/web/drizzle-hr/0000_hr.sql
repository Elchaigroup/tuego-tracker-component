-- The HR tracker's own tables (TRACKER_INSTANCE=hr only). Safe to run again: scripts/migrate.ts applies every file on each deploy.
create table if not exists hr_jobs (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  department text not null default '',
  location text not null default '',
  employment_type text not null default '',
  workplace text not null default '',
  salary text not null default '',
  summary text not null default '',
  description text not null default '',
  requirements text not null default '',
  questions text[] not null default '{}',
  status text not null default 'draft',
  campaigns text[] not null default '{}',
  published_at timestamptz,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists hr_applicants (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null unique,
  job_id uuid not null references hr_jobs(id),
  full_name text not null,
  email text not null,
  phone text not null,
  city text not null default '',
  experience text not null default '',
  visa_status text not null default '',
  notice_period text not null default '',
  expected_salary text not null default '',
  heard_from text not null default '',
  answers jsonb not null default '[]',
  source text not null default 'direct',
  utm_source text not null default '',
  utm_medium text not null default '',
  utm_campaign text not null default '',
  utm_content text not null default '',
  referrer text not null default '',
  status text not null default 'new',
  consent_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists hr_applicants_job_idx on hr_applicants (job_id, created_at);
create index if not exists hr_applicants_created_idx on hr_applicants (created_at);
create table if not exists hr_cvs (
  applicant_id uuid primary key references hr_applicants(id) on delete cascade,
  file_name text not null,
  mime text not null,
  size integer not null,
  data bytea not null
);
create table if not exists hr_events (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid not null references hr_applicants(id) on delete cascade,
  actor text not null,
  kind text not null,
  from_value text,
  to_value text,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists hr_events_applicant_idx on hr_events (applicant_id, created_at);
create table if not exists hr_visits (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references hr_jobs(id) on delete cascade,
  source text not null,
  utm_campaign text not null default '',
  utm_content text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists hr_visits_created_idx on hr_visits (created_at);
