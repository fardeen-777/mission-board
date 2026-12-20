-- Performance Tracker: KPIs per person and links from tasks to KPIs, v1.0
-- Run after 007. Safe to run again.
--
--   * kpis             one row per person per KPI: what it tracks (quantity, quality, time) and its weight
--   * assignment_kpis  which KPIs a task assignment counts toward (one or more)
--   * tasks.kpi_ids    the KPIs a member picked when proposing a task (copied to assignment_kpis on approval)
--
-- Who can do what
--   a person reads their own KPIs; a supervisor reads and manages KPIs of their own team; the superadmin all.

-- 1. KPIs ----------------------------------------------------------------------------------
create table if not exists public.kpis (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles(id) on delete cascade,
  name        text not null check (length(btrim(name)) > 0),
  description text not null default '',
  tracks_quantity boolean not null default false,
  tracks_quality  boolean not null default false,
  tracks_time     boolean not null default true,
  weight      numeric not null default 1 check (weight > 0),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (owner_id, name)
);
create index if not exists kpis_owner_idx on public.kpis(owner_id);

alter table public.kpis enable row level security;
drop policy if exists kpis_read  on public.kpis;
drop policy if exists kpis_write on public.kpis;
create policy kpis_read  on public.kpis for select to authenticated
  using (owner_id = auth.uid() or public.supervises(owner_id));
create policy kpis_write on public.kpis for all to authenticated
  using (public.supervises(owner_id)) with check (public.supervises(owner_id));

-- 2. Links from assignments to KPIs --------------------------------------------------------
create table if not exists public.assignment_kpis (
  assignment_id uuid not null references public.task_assignments(id) on delete cascade,
  kpi_id        uuid not null references public.kpis(id) on delete cascade,
  primary key (assignment_id, kpi_id)
);
create index if not exists assignment_kpis_kpi_idx on public.assignment_kpis(kpi_id);

-- A link must join an assignment to a KPI of the same person.
create or replace function public.assignment_kpi_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select assignee_id from public.task_assignments where id = new.assignment_id)
     is distinct from (select owner_id from public.kpis where id = new.kpi_id) then
    raise exception 'A KPI can only be linked to a task of the person it belongs to';
  end if;
  return new;
end $$;
drop trigger if exists assignment_kpi_guard on public.assignment_kpis;
create trigger assignment_kpi_guard before insert or update on public.assignment_kpis
  for each row execute function public.assignment_kpi_guard();

alter table public.assignment_kpis enable row level security;
drop policy if exists assignment_kpis_read  on public.assignment_kpis;
drop policy if exists assignment_kpis_write on public.assignment_kpis;
-- Visible exactly when the KPI is visible (own KPIs, or the KPIs of people you supervise).
create policy assignment_kpis_read on public.assignment_kpis for select to authenticated
  using (exists (select 1 from public.kpis k where k.id = kpi_id));
create policy assignment_kpis_write on public.assignment_kpis for all to authenticated
  using (exists (select 1 from public.kpis k where k.id = kpi_id and public.supervises(k.owner_id)))
  with check (exists (select 1 from public.kpis k where k.id = kpi_id and public.supervises(k.owner_id)));

-- 3. KPIs picked on a request ----------------------------------------------------------------
alter table public.tasks add column if not exists kpi_ids uuid[] not null default '{}';

-- 4. Grants ----------------------------------------------------------------------------------
grant select, insert, update, delete on public.kpis to authenticated;
grant select, insert, update, delete on public.assignment_kpis to authenticated;

select count(*) as kpis_loaded from public.kpis;
