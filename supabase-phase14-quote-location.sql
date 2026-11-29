-- Phase 14: where each quote comes from. Run once in Supabase -> SQL Editor.
alter table public.quote_requests add column if not exists state text;
alter table public.quote_requests add column if not exists city text;
alter table public.quote_requests add column if not exists lat double precision;
alter table public.quote_requests add column if not exists lng double precision;
alter table public.quote_requests add column if not exists location_source text; -- typed | gps
create index if not exists quote_requests_state_city_idx on public.quote_requests (state, city, created_at);
