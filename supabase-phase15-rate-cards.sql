-- Phase 15: saved rate cards (max 3 per user) and a dated record of every local rate people save.
-- Run once in Supabase -> SQL Editor. Safe to run again.

create table if not exists public.rate_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  name text not null check (char_length(name) between 2 and 40),
  state text,
  city text,
  overrides jsonb not null default '{}'::jsonb,   -- { "<process>": { "<rate key>": number } }
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists rate_cards_user_idx on public.rate_cards (user_id, created_at);

-- A user can keep at most 3 cards. The fourth option in the app is the built-in national default.
create or replace function public.limit_rate_cards() returns trigger language plpgsql as $$
begin
  if (select count(*) from public.rate_cards where user_id = new.user_id) >= 3 then
    raise exception 'rate_card_limit: you can keep up to 3 rate cards';
  end if;
  return new;
end $$;
drop trigger if exists trg_limit_rate_cards on public.rate_cards;
create trigger trg_limit_rate_cards before insert on public.rate_cards for each row execute function public.limit_rate_cards();

create or replace function public.touch_rate_card() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists trg_touch_rate_card on public.rate_cards;
create trigger trg_touch_rate_card before update on public.rate_cards for each row execute function public.touch_rate_card();

alter table public.rate_cards enable row level security;
drop policy if exists "own cards select" on public.rate_cards;
drop policy if exists "own cards insert" on public.rate_cards;
drop policy if exists "own cards update" on public.rate_cards;
drop policy if exists "own cards delete" on public.rate_cards;
create policy "own cards select" on public.rate_cards for select to authenticated using (auth.uid() = user_id);
create policy "own cards insert" on public.rate_cards for insert to authenticated with check (auth.uid() = user_id);
create policy "own cards update" on public.rate_cards for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own cards delete" on public.rate_cards for delete to authenticated using (auth.uid() = user_id);

-- Every saved local rate, one row each, never overwritten. Users can add rows but cannot read them back. Only the server (admin) reads them.
create table if not exists public.local_rates (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  user_id uuid not null,
  card_id uuid,
  material_key text,
  process text,
  rate_key text not null,
  label text,
  unit text,
  value numeric not null,
  state text,
  city text,
  lat double precision,
  lng double precision
);
create index if not exists local_rates_place_idx on public.local_rates (state, city, created_at);
create index if not exists local_rates_item_idx on public.local_rates (material_key, process, rate_key, created_at);

alter table public.local_rates enable row level security;
drop policy if exists "own local rates insert" on public.local_rates;
create policy "own local rates insert" on public.local_rates for insert to authenticated with check (auth.uid() = user_id);
