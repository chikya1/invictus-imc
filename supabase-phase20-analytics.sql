-- Phase 20: own visitor analytics. No IP address is stored. Safe to run more than once.
create table if not exists public.site_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  vid text,            -- random visitor id kept in the browser
  sid text,            -- random session id
  ev text not null,    -- pageview | leave | click | funnel
  page text,
  label text,
  ref text,
  utm_source text, utm_medium text, utm_campaign text,
  device text, browser text,
  dur integer,         -- seconds on page (for leave)
  country text, region text
);
create index if not exists site_events_created_idx on public.site_events (created_at desc);
create index if not exists site_events_ev_idx on public.site_events (ev, created_at desc);
alter table public.site_events enable row level security;  -- no policies: only our server can read or write
