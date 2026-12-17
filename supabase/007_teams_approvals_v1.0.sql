-- Performance Tracker: teams, task approvals with a supervisor response clock, v1.0
-- Run after 001 to 006. Safe to re-run.
--
--   1. Teams. Every person belongs to one team (HRM or Asgard). A supervisor sees and manages only their own team.
--      The superadmin sees every team.
--   2. Task approvals. A member's request is decided by a supervisor: approve (optionally editing it), reject (with a
--      reason) or delete. A rejected request can be revised and sent again. Rejected and deleted items stay visible to
--      the supervisor and superadmin.
--   3. Supervisor response clock. Every request starts a clock of 3 working days (Settings > approval). Each decision is
--      logged in task_decisions with the due time and whether it was late. Nothing is deducted yet; the log is the data
--      for that later.

-- 1. Teams ------------------------------------------------------------------------------------
create table if not exists public.teams (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  created_at timestamptz not null default now()
);
insert into public.teams(name) values ('HRM'), ('Asgard') on conflict (name) do nothing;

alter table public.profiles add column if not exists team_id uuid references public.teams(id);
update public.profiles set team_id = (select id from public.teams where name = 'HRM') where team_id is null;

-- People created without a team (for example by the HRM seed) join HRM.
create or replace function public.trg_profile_team() returns trigger language plpgsql as $$
begin
  if new.team_id is null then new.team_id := (select id from public.teams where name = 'HRM'); end if;
  return new;
end $$;
drop trigger if exists profile_team on public.profiles;
create trigger profile_team before insert on public.profiles for each row execute function public.trg_profile_team();

create or replace function public.my_team() returns uuid
language sql stable security definer set search_path = public as
$$ select team_id from public.profiles where id = auth.uid() $$;

create or replace function public.team_of(u uuid) returns uuid
language sql stable security definer set search_path = public as
$$ select team_id from public.profiles where id = u $$;

-- True for the superadmin, or for a supervisor on the same team as the person.
create or replace function public.supervises(emp uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select public.is_superadmin()
       or (exists (select 1 from public.profiles s where s.id = auth.uid() and s.role = 'supervisor')
           and public.my_team() is not null and public.team_of(emp) = public.my_team()) $$;

create or replace function public.manages(member uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select public.supervises(member) and exists (select 1 from public.profiles where id = member and is_member) $$;

alter table public.teams enable row level security;
drop policy if exists teams_read on public.teams;
drop policy if exists teams_admin on public.teams;
create policy teams_read  on public.teams for select to authenticated using (true);
create policy teams_admin on public.teams for all to authenticated using (public.is_superadmin()) with check (public.is_superadmin());

-- People see only their own team (the superadmin sees everyone through sa_all_profiles).
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or (public.my_team() is not null and team_id = public.my_team()));

-- Tasks belong to a team
alter table public.tasks add column if not exists team_id uuid references public.teams(id);
alter table public.tasks add column if not exists proposed jsonb;                       -- the request as the member sent it
alter table public.tasks add column if not exists proposer_hidden boolean not null default false;
update public.tasks t set team_id = coalesce((select team_id from public.profiles where id = t.proposed_by),
                                             (select team_id from public.profiles where id = t.created_by),
                                             (select id from public.teams where name = 'HRM'))
 where team_id is null;

-- A supervisor can only create tasks for their own team; the superadmin may name the team.
create or replace function public.trg_task_team() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_superadmin() then
    new.team_id := public.my_team();
  else
    new.team_id := coalesce(new.team_id,
                            (select team_id from public.profiles where id = coalesce(new.proposed_by, new.created_by)),
                            (select id from public.teams where name = 'HRM'));
  end if;
  return new;
end $$;
drop trigger if exists task_team on public.tasks;
create trigger task_team before insert on public.tasks for each row execute function public.trg_task_team();

-- Remember the request as sent, so the member can see what a supervisor changed.
create or replace function public.trg_task_snapshot() returns trigger language plpgsql as $$
begin
  if new.proposal = 'pending' and (tg_op = 'INSERT' or old.proposal is distinct from 'pending') then
    new.proposed := jsonb_build_object('title', new.title, 'description', new.description, 'amount', new.amount, 'unit', new.unit);
    new.proposer_hidden := false;
  end if;
  return new;
end $$;
drop trigger if exists task_snapshot on public.tasks;
create trigger task_snapshot before insert or update on public.tasks for each row execute function public.trg_task_snapshot();

create or replace function public.can_see_task(tid uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select public.is_superadmin()
       or exists (select 1 from public.tasks t where t.id = tid and t.deleted_at is null
                   and (t.proposed_by = auth.uid() or (public.is_supervisor() and t.team_id = public.my_team())))
       or exists (select 1 from public.task_assignments a join public.tasks t on t.id = a.task_id
                   where a.task_id = tid and a.assignee_id = auth.uid() and t.deleted_at is null) $$;

create or replace function public.can_manage_task(tid uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select public.is_superadmin()
       or (public.is_supervisor() and exists (select 1 from public.tasks t
                                               where t.id = tid and t.deleted_at is null and t.team_id = public.my_team())) $$;

-- Supervisors can read deleted and rejected items of their own team (the "Rejected and deleted" tab).
drop policy if exists tasks_read_bin on public.tasks;
create policy tasks_read_bin on public.tasks for select to authenticated
  using (deleted_at is not null and public.is_supervisor() and team_id = public.my_team());
drop policy if exists assignments_read_bin on public.task_assignments;
create policy assignments_read_bin on public.task_assignments for select to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_id and t.deleted_at is not null
                  and public.is_supervisor() and t.team_id = public.my_team()));

-- Repeating tasks follow the task
drop policy if exists rec_all on public.task_recurrences;
create policy rec_all on public.task_recurrences for all to authenticated
  using (public.can_manage_task(template_task)) with check (public.can_manage_task(template_task));

-- Assessments follow the team of the person assessed.
create or replace function public.all_sups_signed(aid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  with a as (select e.team_id from public.assessments x join public.profiles e on e.id = x.employee_id where x.id = aid)
  select exists (select 1 from public.profiles s, a where s.role = 'supervisor' and s.team_id = a.team_id)
     and not exists (select 1 from public.profiles s, a
                      where s.role = 'supervisor' and s.team_id = a.team_id
                        and not exists (select 1 from public.assessment_ratings r
                                         where r.assessment_id = aid and r.supervisor_id = s.id and r.signed_at is not null)) $$;

drop policy if exists assessments_read on public.assessments;
create policy assessments_read on public.assessments for select to authenticated
  using (deleted_at is null and (employee_id = auth.uid() or public.supervises(employee_id)));

drop policy if exists feedback_read on public.assessment_feedback;
create policy feedback_read on public.assessment_feedback for select to authenticated
  using (exists (select 1 from public.assessments a where a.id = assessment_id and a.deleted_at is null
                  and (public.supervises(a.employee_id) or (a.employee_id = auth.uid() and public.all_sups_signed(a.id)))));

drop policy if exists ratings_a_read on public.assessment_ratings;
create policy ratings_a_read on public.assessment_ratings for select to authenticated
  using (exists (select 1 from public.assessments a where a.id = assessment_id and a.deleted_at is null
                  and ( (public.supervises(a.employee_id) and (supervisor_id = auth.uid() or public.all_sups_signed(a.id)))
                     or (a.employee_id = auth.uid() and public.all_sups_signed(a.id)) )));

create or replace function public.rating_status() returns table(assessment_id uuid, supervisor_id uuid, has_scores boolean, signed_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.assessment_id, r.supervisor_id,
         case when public.supervises(a.employee_id) then (select count(*) from jsonb_object_keys(r.scores)) > 0 else false end,
         r.signed_at
    from public.assessment_ratings r join public.assessments a on a.id = r.assessment_id
   where a.deleted_at is null and (public.supervises(a.employee_id) or a.employee_id = auth.uid()) $$;

-- Writes to assessments and ratings go through functions; this guard stops a supervisor from touching another team's people.
create or replace function public.trg_team_guard_assessment() returns trigger language plpgsql security definer set search_path = public as $$
declare emp uuid;
begin
  if auth.uid() is null or public.is_superadmin() then return new; end if;
  if tg_table_name = 'assessments' then emp := new.employee_id;
  else select employee_id into emp from public.assessments where id = new.assessment_id; end if;
  if emp = auth.uid() then return new; end if;
  if not public.supervises(emp) then raise exception 'This person is on a different team'; end if;
  return new;
end $$;
drop trigger if exists team_guard on public.assessments;
create trigger team_guard before insert or update on public.assessments for each row execute function public.trg_team_guard_assessment();
drop trigger if exists team_guard on public.assessment_ratings;
create trigger team_guard before insert or update on public.assessment_ratings for each row execute function public.trg_team_guard_assessment();

-- 2. Working days, for the response clock ----------------------------------------------------
insert into public.app_settings(key, value) values ('approval', '{"days":3}'::jsonb) on conflict (key) do nothing;

create or replace function public.is_workday(d date) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare w jsonb := (select value from public.app_settings where key = 'work');
begin
  if w is null or coalesce((w->>'on')::boolean, true) = false then return true; end if;
  if exists (select 1 from jsonb_array_elements_text(coalesce(w->'weekend', '[5,6]'::jsonb)) x where x::int = extract(dow from d)::int) then return false; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(w->'holidays', '[]'::jsonb)) h where h->>'d' = to_char(d, 'YYYY-MM-DD')) then return false; end if;
  return true;
end $$;

-- The date n working days after d (same rule as the app's task deadlines).
create or replace function public.add_work_days(d date, n int) returns date
language plpgsql stable security definer set search_path = public as $$
declare x date := d; c int := 0; g int := 0;
begin
  while c < n and g < 4000 loop
    x := x + 1; g := g + 1;
    if public.is_workday(x) then c := c + 1; end if;
  end loop;
  return x;
end $$;

-- Respond by: the end of the 3rd working day after the request was sent (Asia/Dhaka).
create or replace function public.respond_by(ts timestamptz) returns timestamptz
language sql stable security definer set search_path = public as $$
  select ((public.add_work_days((ts at time zone 'Asia/Dhaka')::date,
            coalesce((select (value->>'days')::int from public.app_settings where key = 'approval'), 3)) + 1)::timestamp
          at time zone 'Asia/Dhaka') - interval '1 second' $$;

-- 3. Decision log ------------------------------------------------------------------------------
create table if not exists public.task_decisions (
  id           bigint generated always as identity primary key,
  task_id      uuid not null references public.tasks(id) on delete cascade,
  team_id      uuid references public.teams(id),
  proposer     uuid references public.profiles(id),
  round        integer not null default 1,                 -- 2, 3 ... when a rejected request is sent again
  submitted_at timestamptz not null default now(),
  respond_by   timestamptz not null,
  decided_at   timestamptz,
  decided_by   uuid references public.profiles(id),
  outcome      text check (outcome in ('approved','rejected','deleted')),
  reason       text not null default '',
  changes      jsonb,                                      -- what the supervisor edited when approving
  late         boolean,
  by_admin     boolean not null default false              -- decided by the superadmin
);
create index if not exists task_decisions_task_idx on public.task_decisions(task_id);
create index if not exists task_decisions_open_idx on public.task_decisions(outcome) where outcome is null;
alter table public.task_decisions enable row level security;
drop policy if exists decisions_read on public.task_decisions;
create policy decisions_read on public.task_decisions for select to authenticated
  using (public.is_superadmin() or proposer = auth.uid() or (public.is_supervisor() and team_id = public.my_team()));

-- A new round starts when a request is sent, sent again after a rejection, reopened, or restored from the bin.
create or replace function public.trg_task_proposal() returns trigger language plpgsql security definer set search_path = public as $$
declare r integer;
begin
  if new.proposal = 'pending' and new.deleted_at is null
     and (tg_op = 'INSERT' or old.proposal is distinct from 'pending' or old.deleted_at is not null)
     and not exists (select 1 from public.task_decisions d where d.task_id = new.id and d.outcome is null) then
    select coalesce(max(round), 0) + 1 into r from public.task_decisions where task_id = new.id;
    insert into public.task_decisions(task_id, team_id, proposer, round, submitted_at, respond_by)
    values (new.id, new.team_id, new.proposed_by, r, now(), public.respond_by(now()));
  end if;
  return null;
end $$;
drop trigger if exists task_proposal on public.tasks;
create trigger task_proposal after insert or update on public.tasks for each row execute function public.trg_task_proposal();

-- Requests already waiting when this file is run get a clock from the day they were sent.
insert into public.task_decisions(task_id, team_id, proposer, round, submitted_at, respond_by)
select t.id, t.team_id, t.proposed_by, 1, t.created_at, public.respond_by(t.created_at)
  from public.tasks t
 where t.proposal = 'pending' and t.deleted_at is null
   and not exists (select 1 from public.task_decisions d where d.task_id = t.id);

-- 4. Approve, reject, resend, delete, restore ---------------------------------------------------
-- Approve (optionally with edits) or reject (reason required). Closes the clock.
create or replace function public.decide_task(
  p_task uuid, p_outcome text, p_title text default null, p_desc text default null, p_priority text default null,
  p_amount integer default null, p_unit text default null, p_reason text default ''
) returns void language plpgsql security definer set search_path = public as $$
declare t public.tasks; d public.task_decisions; ch jsonb := '{}'::jsonb;
        nt text; nd text; na integer; nu text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if p_outcome not in ('approved','rejected') then raise exception 'Unknown decision'; end if;
  select * into t from public.tasks where id = p_task for update;
  if not found or t.deleted_at is not null then raise exception 'Request not found'; end if;
  if not public.can_manage_task(p_task) then raise exception 'You cannot decide on this request'; end if;
  if t.proposal <> 'pending' then raise exception 'This request has already been decided'; end if;
  if p_outcome = 'rejected' and btrim(coalesce(p_reason, '')) = '' then raise exception 'Write a reason for the member'; end if;
  select * into d from public.task_decisions where task_id = p_task and outcome is null order by id desc limit 1 for update;

  if p_outcome = 'approved' then
    nt := coalesce(nullif(btrim(p_title), ''), t.title);
    nd := coalesce(p_desc, t.description);
    na := coalesce(p_amount, t.amount);
    nu := coalesce(p_unit, t.unit::text);
    if nt <> t.title then ch := ch || jsonb_build_object('title', jsonb_build_object('from', t.title, 'to', nt)); end if;
    if nd <> t.description then ch := ch || jsonb_build_object('description', jsonb_build_object('from', t.description, 'to', nd)); end if;
    if na <> t.amount then ch := ch || jsonb_build_object('amount', jsonb_build_object('from', t.amount, 'to', na)); end if;
    if nu <> t.unit::text then ch := ch || jsonb_build_object('unit', jsonb_build_object('from', t.unit, 'to', nu)); end if;
    update public.tasks
       set title = nt, description = nd, priority = coalesce(p_priority, priority::text)::priority_level,
           amount = na, unit = nu::duration_unit, proposal = 'approved', created_by = auth.uid(), decline_reason = ''
     where id = p_task;
  else
    update public.tasks set proposal = 'declined', decline_reason = btrim(p_reason) where id = p_task;
  end if;

  if d.id is not null then
    update public.task_decisions
       set decided_at = now(), decided_by = auth.uid(), outcome = p_outcome,
           reason = case when p_outcome = 'rejected' then btrim(p_reason) else '' end,
           changes = case when ch <> '{}'::jsonb then ch end,
           late = now() > respond_by, by_admin = public.is_superadmin()
     where id = d.id;
  end if;
end $$;

-- The member revises a rejected request and sends it again (a new clock starts).
create or replace function public.resubmit_task(p_task uuid, p_title text, p_desc text, p_amount integer, p_unit text) returns void
language plpgsql security definer set search_path = public as $$
declare t public.tasks;
begin
  select * into t from public.tasks where id = p_task for update;
  if not found or t.deleted_at is not null or t.proposed_by is distinct from auth.uid() or t.proposal <> 'declined' then
    raise exception 'This request cannot be sent again';
  end if;
  if btrim(coalesce(p_title, '')) = '' then raise exception 'Enter a title'; end if;
  update public.tasks
     set title = btrim(p_title), description = coalesce(p_desc, ''), amount = p_amount, unit = p_unit::duration_unit,
         proposal = 'pending', decline_reason = ''
   where id = p_task;
end $$;

-- A rejected request goes back to pending (supervisor or superadmin); a new clock starts.
create or replace function public.reopen_request(p_task uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_manage_task(p_task) then raise exception 'You cannot reopen this request'; end if;
  update public.tasks set proposal = 'pending', decline_reason = '' where id = p_task and proposal = 'declined' and deleted_at is null;
  if not found then raise exception 'Request not found or not rejected'; end if;
end $$;

-- The member removes a rejected request from their own list. Supervisors still see it.
create or replace function public.hide_request(p_task uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.tasks set proposer_hidden = true where id = p_task and proposed_by = auth.uid() and proposal = 'declined';
  if not found then raise exception 'Request not found'; end if;
end $$;

-- Move a request (supervisor) or any task (superadmin) to "Rejected and deleted". A waiting request counts as answered.
create or replace function public.trash_task(p_task uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t public.tasks;
begin
  if not public.can_manage_task(p_task) then raise exception 'You cannot delete this task'; end if;
  select * into t from public.tasks where id = p_task;
  if t.proposal = 'approved' and not public.is_superadmin() then raise exception 'Only the superadmin can delete an approved task'; end if;
  update public.tasks set deleted_at = now(), deleted_by = auth.uid() where id = p_task and deleted_at is null;
  if not found then raise exception 'Task not found'; end if;
  update public.task_decisions
     set decided_at = now(), decided_by = auth.uid(), outcome = 'deleted', late = now() > respond_by, by_admin = public.is_superadmin()
   where task_id = p_task and outcome is null;
end $$;

create or replace function public.restore_task(p_task uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t public.tasks;
begin
  select * into t from public.tasks where id = p_task;
  if not found or t.deleted_at is null then raise exception 'Task not found in the deleted list'; end if;
  if not (public.is_superadmin() or (public.is_supervisor() and t.team_id = public.my_team())) then raise exception 'You cannot restore this task'; end if;
  update public.tasks set deleted_at = null, deleted_by = null where id = p_task;
end $$;

-- 5. Grants -----------------------------------------------------------------------------------
grant select, insert, update, delete on public.teams to authenticated;
grant select on public.task_decisions to authenticated;
revoke insert, update, delete on public.task_decisions from authenticated;
revoke all on function public.decide_task(uuid,text,text,text,text,integer,text,text) from public, anon;
revoke all on function public.resubmit_task(uuid,text,text,integer,text) from public, anon;
revoke all on function public.reopen_request(uuid) from public, anon;
revoke all on function public.hide_request(uuid) from public, anon;
revoke all on function public.trash_task(uuid) from public, anon;
revoke all on function public.restore_task(uuid) from public, anon;
revoke all on function public.rating_status() from public, anon;
grant execute on function public.decide_task(uuid,text,text,text,text,integer,text,text) to authenticated;
grant execute on function public.resubmit_task(uuid,text,text,integer,text) to authenticated;
grant execute on function public.reopen_request(uuid) to authenticated;
grant execute on function public.hide_request(uuid) to authenticated;
grant execute on function public.trash_task(uuid) to authenticated;
grant execute on function public.restore_task(uuid) to authenticated;
grant execute on function public.rating_status() to authenticated;

select t.name as team, count(p.id) as people from public.teams t left join public.profiles p on p.team_id = t.id group by t.name order by t.name;
