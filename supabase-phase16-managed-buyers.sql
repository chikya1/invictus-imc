-- Phase 16: buyer accounts created by Invictus admin (customers who do not want to sign up themselves).
-- Safe to run more than once.
alter table public.buyers add column if not exists managed_by_admin boolean default false;
alter table public.buyers add column if not exists poc_name text;
alter table public.buyers add column if not exists city text;
alter table public.buyers add column if not exists state text;
alter table public.buyers add column if not exists last_login timestamptz;
alter table public.buyers add column if not exists submitted_at timestamptz default now();
