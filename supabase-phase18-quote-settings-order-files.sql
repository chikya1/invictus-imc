-- Phase 18: Instant Quote settings (charge on or off, price) and multiple drawings per order.
-- Safe to run more than once.

create table if not exists public.quote_settings (
  id integer primary key default 1 check (id = 1),
  charge_enabled boolean not null default true,
  price_inr numeric not null default 20 check (price_inr >= 0),
  free_quotes integer not null default 0 check (free_quotes >= 0),
  app_free boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.quote_settings (id) values (1) on conflict (id) do nothing;
-- Row level security on, no policies: only our server can read or change it.
alter table public.quote_settings enable row level security;

-- Up to 5 drawings or files per open order.
alter table public.manufacturing_orders add column if not exists drawing_files jsonb;
