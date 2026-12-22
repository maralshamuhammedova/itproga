-- itproga.ru — схема Supabase (PostgreSQL), применена 22.12.2026 в проекте xeujqqgrfaztikuzoqug.
-- Доступ: Row Level Security, каждый пользователь видит только свои строки.

create extension if not exists pgcrypto;

create table if not exists public.scenarios (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null default 'Сценарий',
  state jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.scenarios enable row level security;

drop policy if exists "scenarios_select_own" on public.scenarios;
drop policy if exists "scenarios_insert_own" on public.scenarios;
drop policy if exists "scenarios_update_own" on public.scenarios;
drop policy if exists "scenarios_delete_own" on public.scenarios;
create policy "scenarios_select_own" on public.scenarios for select to authenticated using (owner = auth.uid());
create policy "scenarios_insert_own" on public.scenarios for insert to authenticated with check (owner = auth.uid());
create policy "scenarios_update_own" on public.scenarios for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
create policy "scenarios_delete_own" on public.scenarios for delete to authenticated using (owner = auth.uid());
grant select, insert, update, delete on public.scenarios to authenticated;

create table if not exists public.audit_log (
  id bigserial primary key,
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  scenario_id uuid references public.scenarios(id) on delete set null,
  action text not null,
  detail jsonb default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.audit_log enable row level security;
drop policy if exists "audit_select_own" on public.audit_log;
drop policy if exists "audit_insert_own" on public.audit_log;
create policy "audit_select_own" on public.audit_log for select to authenticated using (owner = auth.uid());
create policy "audit_insert_own" on public.audit_log for insert to authenticated with check (owner = auth.uid());
grant select, insert on public.audit_log to authenticated;
grant usage on sequence public.audit_log_id_seq to authenticated;
