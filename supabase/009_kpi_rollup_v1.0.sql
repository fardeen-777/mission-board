-- Performance Tracker: KPIs that feed a supervisor's KPI, v1.0
-- Run after 008. Safe to run again.
--
-- A person's KPI can "feed" a KPI of their supervisor. The supervisor KPI has no tasks of its own:
-- its score is the average of the scores of the KPIs that feed it, weighted by their weights.

alter table public.kpis add column if not exists parent_id uuid references public.kpis(id) on delete set null;
create index if not exists kpis_parent_idx on public.kpis(parent_id);

-- The fed KPI must belong to a supervisor (or the superadmin) of the same team, and cannot feed itself.
create or replace function public.kpi_parent_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare p record; o record;
begin
  if new.parent_id is null then return new; end if;
  if new.parent_id = new.id then raise exception 'A KPI cannot feed itself'; end if;
  select k.owner_id, k.parent_id, pr.role::text as role, pr.team_id into p
    from public.kpis k join public.profiles pr on pr.id = k.owner_id where k.id = new.parent_id;
  select team_id into o from public.profiles where id = new.owner_id;
  if p.role not in ('supervisor','superadmin') then raise exception 'A KPI can only feed a KPI that belongs to a supervisor'; end if;
  if p.parent_id is not null then raise exception 'A KPI that feeds another KPI cannot be fed itself'; end if;
  if p.team_id is distinct from o.team_id then raise exception 'A KPI can only feed a supervisor KPI in the same team'; end if;
  return new;
end $$;
drop trigger if exists kpi_parent_guard on public.kpis;
create trigger kpi_parent_guard before insert or update of parent_id, owner_id on public.kpis
  for each row execute function public.kpi_parent_guard();

select count(*) as kpis_feeding_a_supervisor_kpi from public.kpis where parent_id is not null;
