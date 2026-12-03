-- Phase 19: manufacturer accounts created by Invictus admin. Safe to run more than once.
alter table public.manufacturers add column if not exists managed_by_admin boolean default false;
alter table public.manufacturers add column if not exists poc_name text;
alter table public.manufacturers add column if not exists city text;
alter table public.manufacturers add column if not exists state text;
alter table public.manufacturers add column if not exists mobile text;
alter table public.manufacturers add column if not exists last_login timestamptz;
alter table public.manufacturers add column if not exists submitted_at timestamptz default now();
