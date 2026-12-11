-- How a job pays, and the applicant's agreement to it when it isn't a normal salary.
alter table hr_jobs add column if not exists pay_type text not null default 'paid';
alter table hr_applicants add column if not exists pay_type text not null default 'paid';
alter table hr_applicants add column if not exists pay_accepted_at timestamptz;
