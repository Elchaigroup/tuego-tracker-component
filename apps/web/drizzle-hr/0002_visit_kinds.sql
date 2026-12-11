-- What a row counts: 'visit' (someone arrived at the careers site), 'job' (opened a job page), 'start' (began the form).
alter table hr_visits alter column job_id drop not null;
alter table hr_visits add column if not exists kind text not null default 'job';
