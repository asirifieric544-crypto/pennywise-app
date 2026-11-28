-- Canonical PennyWise database schema. Run this entire file in the Supabase SQL
-- Editor to create or update the app's tables, RLS policies, RPCs, and Realtime setup.
-- Applying this schema does not clear existing account data.

create extension if not exists pgcrypto;

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (type in ('income', 'expense')),
  amount numeric(12, 2) not null check (amount > 0),
  category text not null check (char_length(category) between 1 and 60),
  date date not null,
  note text not null default '' check (char_length(note) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists transactions_user_date_idx
  on public.transactions (user_id, date desc);

alter table public.transactions enable row level security;
alter table public.transactions replica identity full;
drop policy if exists "Users can read their transactions" on public.transactions;
drop policy if exists "Users can insert their transactions" on public.transactions;
drop policy if exists "Users can update their transactions" on public.transactions;
drop policy if exists "Users can delete their transactions" on public.transactions;
create policy "Users can read their transactions"
  on public.transactions for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users can insert their transactions"
  on public.transactions for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Users can update their transactions"
  on public.transactions for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Users can delete their transactions"
  on public.transactions for delete to authenticated
  using ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.transactions to authenticated;
grant select, delete on public.transactions to service_role;
revoke all on public.transactions from public, anon;

create table if not exists public.monthly_budgets (
  user_id uuid not null references auth.users (id) on delete cascade,
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  amount numeric(12, 2) not null check (amount > 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, month)
);

alter table public.monthly_budgets enable row level security;
alter table public.monthly_budgets replica identity full;
drop policy if exists "Users can manage their monthly budgets" on public.monthly_budgets;
create policy "Users can manage their monthly budgets"
  on public.monthly_budgets for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.monthly_budgets to authenticated;
grant select, delete on public.monthly_budgets to service_role;
revoke all on public.monthly_budgets from public, anon;

create table if not exists public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  subscription jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists push_subscriptions_user_idx
  on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
drop policy if exists "Users can manage their push subscriptions" on public.push_subscriptions;
create policy "Users can manage their push subscriptions"
  on public.push_subscriptions for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant select, delete on public.push_subscriptions to service_role;
revoke all on public.push_subscriptions from public, anon;

create table if not exists public.budget_notification_state (
  user_id uuid not null references auth.users (id) on delete cascade,
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  threshold integer not null check (threshold in (80, 100)),
  sent_at timestamptz not null default now(),
  primary key (user_id, month, threshold)
);

alter table public.budget_notification_state enable row level security;
revoke all on public.budget_notification_state from public, anon, authenticated;
grant select, insert, delete on public.budget_notification_state to service_role;

create or replace function public.replace_account_data(
  p_transactions jsonb,
  p_budgets jsonb
)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
declare
  owner_id uuid := auth.uid();
begin
  if owner_id is null then
    raise exception 'Authentication required';
  end if;
  if jsonb_typeof(p_transactions) is distinct from 'array'
    or jsonb_typeof(p_budgets) is distinct from 'array' then
    raise exception 'Invalid backup data';
  end if;

  delete from public.transactions where user_id = owner_id;
  insert into public.transactions (id, user_id, type, amount, category, date, note)
  select payload_row.id,
    owner_id,
    payload_row.type,
    payload_row.amount,
    payload_row.category,
    payload_row.date,
    coalesce(payload_row.note, '')
  from jsonb_to_recordset(p_transactions) as payload_row(
    id uuid,
    type text,
    amount numeric,
    category text,
    date date,
    note text
  );

  delete from public.monthly_budgets where user_id = owner_id;
  insert into public.monthly_budgets (user_id, month, amount)
  select owner_id, payload_row.month, payload_row.amount
  from jsonb_to_recordset(p_budgets) as payload_row(month text, amount numeric);
end;
$$;

create or replace function public.merge_legacy_data(
  p_transactions jsonb,
  p_budgets jsonb
)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
declare
  owner_id uuid := auth.uid();
begin
  if owner_id is null then
    raise exception 'Authentication required';
  end if;
  if jsonb_typeof(p_transactions) is distinct from 'array'
    or jsonb_typeof(p_budgets) is distinct from 'array' then
    raise exception 'Invalid import data';
  end if;

  insert into public.transactions (id, user_id, type, amount, category, date, note)
  select payload_row.id,
    owner_id,
    payload_row.type,
    payload_row.amount,
    payload_row.category,
    payload_row.date,
    coalesce(payload_row.note, '')
  from jsonb_to_recordset(p_transactions) as payload_row(
    id uuid,
    type text,
    amount numeric,
    category text,
    date date,
    note text
  )
  on conflict (id) do nothing;
  insert into public.monthly_budgets (user_id, month, amount)
  select owner_id, payload_row.month, payload_row.amount
  from jsonb_to_recordset(p_budgets) as payload_row(month text, amount numeric)
  on conflict (user_id, month) do nothing;
end;
$$;

revoke all on function public.replace_account_data(jsonb, jsonb) from public, anon;
grant execute on function public.replace_account_data(jsonb, jsonb) to authenticated;
revoke all on function public.merge_legacy_data(jsonb, jsonb) from public, anon;
grant execute on function public.merge_legacy_data(jsonb, jsonb) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'transactions'
    ) then
      execute 'alter publication supabase_realtime add table public.transactions';
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'monthly_budgets'
    ) then
      execute 'alter publication supabase_realtime add table public.monthly_budgets';
    end if;
  end if;
end;
$$;
