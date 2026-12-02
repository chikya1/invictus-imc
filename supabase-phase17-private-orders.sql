-- Phase 17: private orders (members only, or selected manufacturers only).
-- These tables have row level security ON and NO policies, so the public website key can read nothing.
-- Only our server (service key) can read or write them. Safe to run more than once.

create table if not exists public.private_orders (
  id uuid primary key default gen_random_uuid(),
  order_code text unique not null,
  buyer_id bigint,
  part_name text not null,
  industry text,
  annual_quantity text,
  monthly_quantity text,
  material text,
  process text,
  details text,
  bid_deadline timestamptz,
  visibility text not null default 'selected' check (visibility in ('members','selected')),
  status text not null default 'open' check (status in ('open','closed','awarded')),
  files jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.private_order_access (
  order_id uuid not null references public.private_orders(id) on delete cascade,
  manufacturer_id bigint not null,
  created_at timestamptz not null default now(),
  primary key (order_id, manufacturer_id)
);

create table if not exists public.private_order_bids (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.private_orders(id) on delete cascade,
  manufacturer_id bigint not null,
  price text,
  quantity text,
  lead_days integer,
  notes text,
  created_at timestamptz not null default now(),
  unique (order_id, manufacturer_id)
);

alter table public.private_orders enable row level security;
alter table public.private_order_access enable row level security;
alter table public.private_order_bids enable row level security;

-- Private storage bucket for drawings (not public).
insert into storage.buckets (id, name, public) values ('private-drawings', 'private-drawings', false)
on conflict (id) do update set public = false;
