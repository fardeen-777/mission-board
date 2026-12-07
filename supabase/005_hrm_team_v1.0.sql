-- Performance Tracker: HRM team setup, v1.0
-- Run after 001, 002, 003 and 004. Safe to re-run. Contains no personal data.
--
-- What this does
--   * Adds the superadmin role (full control over everything) and keeps supervisor and member.
--   * Both supervisors can manage every task and rate every team member.
--   * Each assessment is rated separately by each supervisor; the final rating is their average.
--   * Soft delete (a bin) for tasks and assessments, so the superadmin can restore them.
--   * Activity log written by the database itself (cannot be bypassed from the app).
--   * Superadmin functions: reset a task, set a password.
-- Old test data in assessments is not kept (it was test data only).

create extension if not exists pgcrypto;

-- 1. Roles: use plain text so a new role needs no enum change.
alter table public.profiles alter column role drop default;
alter table public.profiles alter column role type text using role::text;
alter table public.profiles alter column role set default 'member';
alter table public.profiles drop constraint if exists profiles_role_ok;
alter table public.profiles add constraint profiles_role_ok check (role in ('superadmin','supervisor','member'));
alter table public.profiles add column if not exists staff_id    text not null default '';
alter table public.profiles add column if not exists designation text not null default '';
alter table public.profiles add column if not exists is_member   boolean not null default true;  -- true = gets tasks and monthly assessments

-- 2. Helper functions
create or replace function public.is_superadmin() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.profiles where id = auth.uid() and role = 'superadmin') $$;

-- "Supervisor" now means supervisor or superadmin (both can manage tasks and rate).
create or replace function public.is_supervisor() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.profiles where id = auth.uid() and role in ('supervisor','superadmin')) $$;

-- Supervisors manage every team member.
create or replace function public.manages(member uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select public.is_supervisor() and exists (select 1 from public.profiles where id = member and is_member) $$;

create or replace function public.pname(u uuid) returns text
language sql stable security definer set search_path = public as
$$ select coalesce((select full_name from public.profiles where id = u), 'someone') $$;

-- 3. Tasks: soft delete, optional owner, original deadline kept for resets
alter table public.tasks alter column created_by drop not null;
alter table public.tasks add column if not exists deleted_at timestamptz;
alter table public.tasks add column if not exists deleted_by uuid references public.profiles(id);
alter table public.task_assignments add column if not exists orig_start_at    timestamptz;
alter table public.task_assignments add column if not exists orig_deadline_at timestamptz;
update public.task_assignments set orig_start_at = coalesce(orig_start_at, start_at), orig_deadline_at = coalesce(orig_deadline_at, deadline_at);

create or replace function public.trg_assignment_orig() returns trigger
language plpgsql as $$
begin
  new.orig_start_at := coalesce(new.orig_start_at, new.start_at);
  new.orig_deadline_at := coalesce(new.orig_deadline_at, new.deadline_at);
  return new;
end $$;
drop trigger if exists assignment_orig on public.task_assignments;
create trigger assignment_orig before insert on public.task_assignments for each row execute function public.trg_assignment_orig();

create or replace function public.can_see_task(tid uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select public.is_superadmin()
       or exists (select 1 from public.tasks t where t.id = tid and t.deleted_at is null and (public.is_supervisor() or t.proposed_by = auth.uid()))
       or exists (select 1 from public.task_assignments a join public.tasks t on t.id = a.task_id
                   where a.task_id = tid and a.assignee_id = auth.uid() and t.deleted_at is null) $$;

create or replace function public.can_manage_task(tid uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select public.is_superadmin()
       or (public.is_supervisor() and exists (select 1 from public.tasks t where t.id = tid and t.deleted_at is null)) $$;

create or replace function public.can_manage_assignment(aid uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.task_assignments a where a.id = aid and public.can_manage_task(a.task_id)) $$;

create or replace function public.can_see_assignment(aid uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.task_assignments a
                   where a.id = aid and (public.can_manage_task(a.task_id) or (a.assignee_id = auth.uid() and public.can_see_task(a.task_id)))) $$;

create or replace function public.submit_assignment(p_assignment uuid, p_note text default '') returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.task_assignments a
     set status = 'submitted', submitted_at = now(), submit_note = coalesce(p_note, '')
   where a.id = p_assignment and a.assignee_id = auth.uid() and a.status in ('in_progress','revision')
     and exists (select 1 from public.tasks t where t.id = a.task_id and t.deleted_at is null);
  if not found then raise exception 'Task not found or not open for submission'; end if;
end $$;

-- 4. Task policies
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (true);
drop policy if exists sa_all_profiles on public.profiles;
create policy sa_all_profiles on public.profiles for all to authenticated using (public.is_superadmin()) with check (public.is_superadmin());

drop policy if exists tasks_read on public.tasks;
drop policy if exists tasks_insert_supervisor on public.tasks;
drop policy if exists tasks_insert_member on public.tasks;
drop policy if exists tasks_update on public.tasks;
drop policy if exists tasks_delete on public.tasks;
drop policy if exists sa_all_tasks on public.tasks;
create policy tasks_read on public.tasks for select to authenticated using (public.can_see_task(id));
create policy tasks_insert_supervisor on public.tasks for insert to authenticated
  with check (public.is_supervisor() and created_by = auth.uid() and proposed_by is null and proposal = 'approved');
create policy tasks_insert_member on public.tasks for insert to authenticated
  with check (not public.is_supervisor() and proposed_by = auth.uid() and proposal = 'pending' and created_by is null);
create policy tasks_update on public.tasks for update to authenticated
  using (public.can_manage_task(id) and deleted_at is null) with check (public.can_manage_task(id) and deleted_at is null);
create policy tasks_delete on public.tasks for delete to authenticated
  using (proposed_by = auth.uid() and proposal = 'pending' and not public.is_supervisor());
create policy sa_all_tasks on public.tasks for all to authenticated using (public.is_superadmin()) with check (public.is_superadmin());

drop policy if exists assignments_read on public.task_assignments;
drop policy if exists assignments_insert on public.task_assignments;
drop policy if exists assignments_update on public.task_assignments;
drop policy if exists assignments_delete on public.task_assignments;
drop policy if exists sa_all_assignments on public.task_assignments;
create policy assignments_read on public.task_assignments for select to authenticated
  using (public.can_manage_task(task_id) or (assignee_id = auth.uid() and public.can_see_task(task_id)));
create policy assignments_insert on public.task_assignments for insert to authenticated
  with check (public.can_manage_task(task_id) and public.manages(assignee_id));
create policy assignments_update on public.task_assignments for update to authenticated
  using (public.can_manage_task(task_id)) with check (public.can_manage_task(task_id) and public.manages(assignee_id));
create policy assignments_delete on public.task_assignments for delete to authenticated using (public.can_manage_task(task_id));
create policy sa_all_assignments on public.task_assignments for all to authenticated using (public.is_superadmin()) with check (public.is_superadmin());

-- ratings, messages and extensions already use the helper functions above; add the superadmin override
drop policy if exists sa_all_ratings on public.quality_ratings;
create policy sa_all_ratings on public.quality_ratings for all to authenticated using (public.is_superadmin()) with check (public.is_superadmin());
drop policy if exists sa_all_messages on public.task_messages;
create policy sa_all_messages on public.task_messages for all to authenticated using (public.is_superadmin()) with check (public.is_superadmin());
drop policy if exists sa_all_extensions on public.task_extensions;
create policy sa_all_extensions on public.task_extensions for all to authenticated using (public.is_superadmin()) with check (public.is_superadmin());
-- messages and extensions were written with author_id / created_by = auth.uid(); the superadmin may write as anyone
drop policy if exists messages_insert on public.task_messages;
create policy messages_insert on public.task_messages for insert to authenticated
  with check (public.can_manage_assignment(assignment_id) and author_id = auth.uid());
drop policy if exists extensions_insert on public.task_extensions;
create policy extensions_insert on public.task_extensions for insert to authenticated
  with check (public.can_manage_assignment(assignment_id) and created_by = auth.uid());

-- 5. Assessments: two supervisor ratings, soft delete
alter table public.assessments drop column if exists sup_scores cascade;
alter table public.assessments drop column if exists sup_designation;
alter table public.assessments drop column if exists review_date;
alter table public.assessments drop column if exists sup_signed_at;
alter table public.assessments add column if not exists c_by uuid references public.profiles(id);
alter table public.assessments add column if not exists deleted_at timestamptz;
alter table public.assessments add column if not exists deleted_by uuid references public.profiles(id);

create table if not exists public.assessment_ratings (
  id            uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments(id) on delete cascade,
  supervisor_id uuid not null references public.profiles(id),
  scores        jsonb not null default '{}'::jsonb,
  designation   text not null default '',
  review_date   date,
  signed_at     timestamptz,
  updated_at    timestamptz not null default now(),
  unique (assessment_id, supervisor_id),
  constraint assessment_ratings_ok check (public.valid_scores(scores))
);
create index if not exists assessment_ratings_assessment_idx on public.assessment_ratings(assessment_id);

drop function if exists public.save_my_assessment(date,text,text,text,jsonb,text,text,text,boolean);

-- Employee saves their own half (the superadmin can save for anyone, at any time).
create or replace function public.save_self_assessment(
  p_employee uuid, p_month date, p_emp_code text, p_designation text, p_department text,
  p_scores jsonb, p_b1 text, p_b2 text, p_b3 text, p_submit boolean default false
) returns void
language plpgsql security definer set search_path = public as $$
declare emp uuid := coalesce(p_employee, auth.uid()); adm boolean := public.is_superadmin(); cur public.assessments;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if emp <> auth.uid() and not adm then raise exception 'You can only save your own assessment'; end if;
  if not exists (select 1 from public.profiles where id = emp and is_member) then raise exception 'This person is not on the assessed team'; end if;
  if p_month <> date_trunc('month', p_month)::date then raise exception 'Month must be the first day of a month'; end if;
  if p_month > date_trunc('month', now())::date and not adm then raise exception 'You cannot assess a future month'; end if;
  if not public.valid_scores(coalesce(p_scores, '{}'::jsonb)) then raise exception 'Scores must be whole numbers from 0 to 6'; end if;
  if p_submit and (select count(*) from jsonb_object_keys(coalesce(p_scores, '{}'::jsonb))) < 10 then
    raise exception 'Rate all 10 criteria before submitting';
  end if;
  select * into cur from public.assessments where employee_id = emp and month = p_month;
  if found and cur.deleted_at is not null then raise exception 'This assessment is in the bin'; end if;
  if found and cur.emp_signed_at is not null and not adm then
    raise exception 'This assessment is already submitted. Ask a supervisor to reopen it.';
  end if;
  insert into public.assessments as a (employee_id, month, emp_code, designation, department, self_scores, b1, b2, b3, emp_signed_at)
  values (emp, p_month, coalesce(p_emp_code,''), coalesce(p_designation,''), coalesce(p_department,''),
          coalesce(p_scores,'{}'::jsonb), coalesce(p_b1,''), coalesce(p_b2,''), coalesce(p_b3,''),
          case when p_submit then now() end)
  on conflict (employee_id, month) do update
     set emp_code = excluded.emp_code, designation = excluded.designation, department = excluded.department,
         self_scores = excluded.self_scores, b1 = excluded.b1, b2 = excluded.b2, b3 = excluded.b3,
         emp_signed_at = case when p_submit then now() else a.emp_signed_at end;
end $$;

-- A supervisor saves their own rating column and, if needed, the shared written part (Part C).
-- p_c holds only the Part C fields that were edited, e.g. {"c1":"text"}. The superadmin may act for either supervisor.
create or replace function public.save_sup_assessment(
  p_employee uuid, p_month date, p_supervisor uuid, p_scores jsonb, p_designation text, p_review_date date,
  p_c jsonb default null, p_sign boolean default false
) returns void
language plpgsql security definer set search_path = public as $$
declare sup uuid := coalesce(p_supervisor, auth.uid()); adm boolean := public.is_superadmin();
        aid uuid; adel timestamptz; cur public.assessment_ratings;
begin
  if auth.uid() is null or not public.is_supervisor() then raise exception 'Only supervisors can rate'; end if;
  if sup <> auth.uid() and not adm then raise exception 'You can only save your own rating'; end if;
  if not exists (select 1 from public.profiles where id = sup and role = 'supervisor') then raise exception 'Ratings belong to a supervisor'; end if;
  if not exists (select 1 from public.profiles where id = p_employee and is_member) then raise exception 'This person is not on the assessed team'; end if;
  if p_month <> date_trunc('month', p_month)::date then raise exception 'Month must be the first day of a month'; end if;
  if not public.valid_scores(coalesce(p_scores, '{}'::jsonb)) then raise exception 'Scores must be whole numbers from 0 to 6'; end if;
  if p_sign and (select count(*) from jsonb_object_keys(coalesce(p_scores, '{}'::jsonb))) < 10 then
    raise exception 'Rate all 10 criteria before finalising';
  end if;
  insert into public.assessments (employee_id, month) values (p_employee, p_month) on conflict (employee_id, month) do nothing;
  select id, deleted_at into aid, adel from public.assessments where employee_id = p_employee and month = p_month;
  if adel is not null then raise exception 'This assessment is in the bin'; end if;
  select * into cur from public.assessment_ratings where assessment_id = aid and supervisor_id = sup;
  if found and cur.signed_at is not null and not adm then
    raise exception 'This rating is already finalised. Reopen it first.';
  end if;
  insert into public.assessment_ratings as r (assessment_id, supervisor_id, scores, designation, review_date, signed_at)
  values (aid, sup, coalesce(p_scores,'{}'::jsonb), coalesce(p_designation,''), p_review_date, case when p_sign then now() end)
  on conflict (assessment_id, supervisor_id) do update
     set scores = excluded.scores, designation = excluded.designation, review_date = excluded.review_date,
         signed_at = case when p_sign then now() else r.signed_at end, updated_at = now();
  if p_c is not null and p_c <> '{}'::jsonb then
    update public.assessments
       set c1 = coalesce(p_c->>'c1', c1), c2 = coalesce(p_c->>'c2', c2), c3 = coalesce(p_c->>'c3', c3), c4 = coalesce(p_c->>'c4', c4),
           c_by = auth.uid()
     where id = aid;
  end if;
end $$;

-- Reopen a signed part: which = 'emp' (the employee's submission) or 'sup' (a supervisor's rating).
create or replace function public.reopen_assessment(p_employee uuid, p_month date, p_which text, p_supervisor uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare aid uuid; sup uuid := coalesce(p_supervisor, auth.uid());
begin
  if not public.is_supervisor() then raise exception 'Only supervisors can reopen'; end if;
  select id into aid from public.assessments where employee_id = p_employee and month = p_month and deleted_at is null;
  if aid is null then raise exception 'Assessment not found'; end if;
  if p_which = 'emp' then
    update public.assessments set emp_signed_at = null where id = aid;
  elsif p_which = 'sup' then
    if sup <> auth.uid() and not public.is_superadmin() then raise exception 'You can only reopen your own rating'; end if;
    update public.assessment_ratings set signed_at = null where assessment_id = aid and supervisor_id = sup;
  else raise exception 'Unknown section'; end if;
end $$;

-- Assessment policies: reads only; every write goes through the functions above (or the superadmin policy).
drop policy if exists assessments_read on public.assessments;
drop policy if exists assessments_insert on public.assessments;
drop policy if exists assessments_update on public.assessments;
drop policy if exists assessments_delete on public.assessments;
drop policy if exists sa_all_assessments on public.assessments;
create policy assessments_read on public.assessments for select to authenticated
  using (deleted_at is null and (employee_id = auth.uid() or public.is_supervisor()));
create policy sa_all_assessments on public.assessments for all to authenticated using (public.is_superadmin()) with check (public.is_superadmin());

alter table public.assessment_ratings enable row level security;
drop policy if exists ratings_a_read on public.assessment_ratings;
drop policy if exists sa_all_assessment_ratings on public.assessment_ratings;
create policy ratings_a_read on public.assessment_ratings for select to authenticated
  using (exists (select 1 from public.assessments a where a.id = assessment_id and a.deleted_at is null
                  and (a.employee_id = auth.uid() or public.is_supervisor())));
create policy sa_all_assessment_ratings on public.assessment_ratings for all to authenticated using (public.is_superadmin()) with check (public.is_superadmin());

-- 6. Activity log (written by triggers; only the superadmin can read it)
create table if not exists public.activity_log (
  id            bigint generated always as identity primary key,
  at            timestamptz not null default now(),
  actor_id      uuid,
  actor_name    text not null default 'System',
  action        text not null,
  entity        text not null,
  entity_id     uuid,
  task_id       uuid,
  assignment_id uuid,
  subject_id    uuid,
  summary       text not null,
  details       jsonb
);
create index if not exists activity_log_at_idx   on public.activity_log(at desc);
create index if not exists activity_log_task_idx on public.activity_log(task_id);
alter table public.activity_log enable row level security;
drop policy if exists activity_read on public.activity_log;
create policy activity_read on public.activity_log for select to authenticated using (public.is_superadmin());

create or replace function public.log_activity(p_action text, p_entity text, p_entity_id uuid, p_task uuid, p_assignment uuid,
                                               p_subject uuid, p_summary text, p_details jsonb default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.activity_log(actor_id, actor_name, action, entity, entity_id, task_id, assignment_id, subject_id, summary, details)
  values (auth.uid(), case when auth.uid() is null then 'System' else public.pname(auth.uid()) end,
          p_action, p_entity, p_entity_id, p_task, p_assignment, p_subject, p_summary, p_details);
end $$;
revoke all on function public.log_activity(text,text,uuid,uuid,uuid,uuid,text,jsonb) from public, anon, authenticated;

create or replace function public.trg_log_tasks() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(case when new.proposal = 'approved' then 'task_created' else 'task_requested' end, 'task', new.id, new.id, null, new.proposed_by,
      case when new.proposal = 'approved' then 'Created task "' || new.title || '"' else 'Requested task "' || new.title || '"' end);
  elsif tg_op = 'UPDATE' then
    if new.deleted_at is not null and old.deleted_at is null then
      perform public.log_activity('task_deleted', 'task', new.id, new.id, null, null, 'Moved task "' || new.title || '" to the bin');
    elsif new.deleted_at is null and old.deleted_at is not null then
      perform public.log_activity('task_restored', 'task', new.id, new.id, null, null, 'Restored task "' || new.title || '" from the bin');
    elsif new.proposal is distinct from old.proposal then
      perform public.log_activity('request_' || new.proposal::text, 'task', new.id, new.id, null, new.proposed_by,
        case new.proposal when 'approved' then 'Approved request "' || new.title || '"'
                          when 'declined' then 'Declined request "' || new.title || '"' || case when new.decline_reason <> '' then ': ' || new.decline_reason else '' end
                          else 'Moved request "' || new.title || '" back to pending' end);
    elsif (new.title, new.description, new.priority, new.amount, new.unit) is distinct from (old.title, old.description, old.priority, old.amount, old.unit) then
      perform public.log_activity('task_edited', 'task', new.id, new.id, null, null, 'Edited task "' || new.title || '"',
        jsonb_build_object('before', jsonb_build_object('title', old.title, 'priority', old.priority, 'amount', old.amount, 'unit', old.unit),
                           'after',  jsonb_build_object('title', new.title, 'priority', new.priority, 'amount', new.amount, 'unit', new.unit)));
    end if;
  else
    perform public.log_activity('task_purged', 'task', old.id, old.id, null, null, 'Permanently deleted task "' || old.title || '"');
  end if;
  return null;
end $$;
drop trigger if exists log_tasks on public.tasks;
create trigger log_tasks after insert or update or delete on public.tasks for each row execute function public.trg_log_tasks();

create or replace function public.trg_log_assignments() returns trigger language plpgsql security definer set search_path = public as $$
declare ttl text; who text;
begin
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.tasks where id = old.task_id) then return null; end if;
    select title into ttl from public.tasks where id = old.task_id;
    perform public.log_activity('unassigned', 'assignment', old.id, old.task_id, old.id, old.assignee_id, 'Removed ' || public.pname(old.assignee_id) || ' from "' || ttl || '"');
    return null;
  end if;
  select title into ttl from public.tasks where id = new.task_id;
  who := public.pname(new.assignee_id);
  if tg_op = 'INSERT' then
    perform public.log_activity('assigned', 'assignment', new.id, new.task_id, new.id, new.assignee_id, 'Assigned "' || ttl || '" to ' || who);
    return null;
  end if;
  if new.status is distinct from old.status then
    if new.status = 'submitted' then
      perform public.log_activity('submitted', 'assignment', new.id, new.task_id, new.id, new.assignee_id, who || ' submitted "' || ttl || '"');
    elsif new.status in ('completed','partial') then
      perform public.log_activity('accepted', 'assignment', new.id, new.task_id, new.id, new.assignee_id,
        'Accepted "' || ttl || '" for ' || who || case when new.status = 'completed' then ' as fully completed' else ' as partially done' end);
    elsif new.status = 'revision' then
      perform public.log_activity('sent_back', 'assignment', new.id, new.task_id, new.id, new.assignee_id, 'Sent "' || ttl || '" back to ' || who || ' for revision');
    elsif new.status = 'in_progress' then
      perform public.log_activity('reset', 'assignment', new.id, new.task_id, new.id, new.assignee_id, 'Reset "' || ttl || '" for ' || who || ' to in progress');
    end if;
  end if;
  if new.deadline_at is distinct from old.deadline_at then
    perform public.log_activity('deadline_changed', 'assignment', new.id, new.task_id, new.id, new.assignee_id,
      'Deadline of "' || ttl || '" for ' || who || ' changed', jsonb_build_object('from', old.deadline_at, 'to', new.deadline_at));
  end if;
  if new.quality_on is distinct from old.quality_on then
    perform public.log_activity('quality_toggled', 'assignment', new.id, new.task_id, new.id, new.assignee_id,
      'Quality scoring ' || case when new.quality_on then 'turned on' else 'turned off' end || ' for ' || who || ' on "' || ttl || '"');
  end if;
  return null;
end $$;
drop trigger if exists log_assignments on public.task_assignments;
create trigger log_assignments after insert or update or delete on public.task_assignments for each row execute function public.trg_log_assignments();

create or replace function public.trg_log_messages() returns trigger language plpgsql security definer set search_path = public as $$
declare tid uuid; ttl text; emp uuid;
begin
  select a.task_id, t.title, a.assignee_id into tid, ttl, emp from public.task_assignments a join public.tasks t on t.id = a.task_id where a.id = new.assignment_id;
  perform public.log_activity('message_sent', 'message', new.id, tid, new.assignment_id, emp,
    'Message to ' || public.pname(emp) || ' on "' || ttl || '": ' || left(new.body, 120));
  return null;
end $$;
drop trigger if exists log_messages on public.task_messages;
create trigger log_messages after insert on public.task_messages for each row execute function public.trg_log_messages();

create or replace function public.trg_log_extensions() returns trigger language plpgsql security definer set search_path = public as $$
declare tid uuid; ttl text; emp uuid;
begin
  select a.task_id, t.title, a.assignee_id into tid, ttl, emp from public.task_assignments a join public.tasks t on t.id = a.task_id where a.id = new.assignment_id;
  perform public.log_activity('extended', 'extension', new.id, tid, new.assignment_id, emp,
    'Extended "' || ttl || '" for ' || public.pname(emp) || ' by ' || new.amount || ' ' || new.unit::text);
  return null;
end $$;
drop trigger if exists log_extensions on public.task_extensions;
create trigger log_extensions after insert on public.task_extensions for each row execute function public.trg_log_extensions();

create or replace function public.trg_log_assessments() returns trigger language plpgsql security definer set search_path = public as $$
declare who text; mon text;
begin
  if tg_op = 'DELETE' then
    perform public.log_activity('assessment_purged', 'assessment', old.id, null, null, old.employee_id,
      'Permanently deleted ' || to_char(old.month, 'Mon YYYY') || ' assessment of ' || public.pname(old.employee_id));
    return null;
  end if;
  who := public.pname(new.employee_id); mon := to_char(new.month, 'Mon YYYY');
  if tg_op = 'INSERT' then
    perform public.log_activity('assessment_started', 'assessment', new.id, null, null, new.employee_id, 'Started ' || mon || ' assessment of ' || who);
    return null;
  end if;
  if new.deleted_at is not null and old.deleted_at is null then
    perform public.log_activity('assessment_deleted', 'assessment', new.id, null, null, new.employee_id, 'Moved ' || mon || ' assessment of ' || who || ' to the bin');
  elsif new.deleted_at is null and old.deleted_at is not null then
    perform public.log_activity('assessment_restored', 'assessment', new.id, null, null, new.employee_id, 'Restored ' || mon || ' assessment of ' || who);
  else
    if new.emp_signed_at is distinct from old.emp_signed_at then
      perform public.log_activity(case when new.emp_signed_at is null then 'assessment_emp_reopened' else 'assessment_emp_submitted' end, 'assessment', new.id, null, null, new.employee_id,
        case when new.emp_signed_at is null then 'Reopened the self-assessment of ' || who || ' for ' || mon else who || ' submitted the self-assessment for ' || mon end);
    elsif (new.self_scores, new.b1, new.b2, new.b3, new.emp_code, new.designation, new.department)
          is distinct from (old.self_scores, old.b1, old.b2, old.b3, old.emp_code, old.designation, old.department) then
      perform public.log_activity('assessment_self_saved', 'assessment', new.id, null, null, new.employee_id, 'Saved the self-assessment of ' || who || ' for ' || mon);
    end if;
    if (new.c1, new.c2, new.c3, new.c4) is distinct from (old.c1, old.c2, old.c3, old.c4) then
      perform public.log_activity('assessment_feedback', 'assessment', new.id, null, null, new.employee_id, 'Wrote supervisor feedback for ' || who || ' (' || mon || ')');
    end if;
  end if;
  return null;
end $$;
drop trigger if exists log_assessments on public.assessments;
create trigger log_assessments after insert or update or delete on public.assessments for each row execute function public.trg_log_assessments();

create or replace function public.trg_log_arating() returns trigger language plpgsql security definer set search_path = public as $$
declare emp uuid; mon text; who text; sup text; sold timestamptz;
begin
  select a.employee_id, to_char(a.month, 'Mon YYYY') into emp, mon from public.assessments a where a.id = new.assessment_id;
  who := public.pname(emp); sup := public.pname(new.supervisor_id);
  if tg_op = 'INSERT' or new.scores is distinct from old.scores then
    perform public.log_activity('assessment_rated', 'assessment', new.assessment_id, null, null, emp, sup || ' rated ' || who || ' for ' || mon);
  end if;
  if tg_op = 'INSERT' then
    sold := null;
  else
    sold := old.signed_at;
  end if;
  if new.signed_at is distinct from sold then
    perform public.log_activity(case when new.signed_at is null then 'assessment_sup_reopened' else 'assessment_sup_finalised' end, 'assessment', new.assessment_id, null, null, emp,
      case when new.signed_at is null then sup || ' reopened the rating of ' || who || ' for ' || mon else sup || ' finalised the rating of ' || who || ' for ' || mon end);
  end if;
  return null;
end $$;
drop trigger if exists log_arating on public.assessment_ratings;
create trigger log_arating after insert or update on public.assessment_ratings for each row execute function public.trg_log_arating();

-- 7. Superadmin functions
-- Put a task back to a fresh state: back to in progress, submission, reviews, ratings, messages and extensions cleared.
-- By default the original deadline returns. Pass p_new_deadline to restart the clock from now instead.
create or replace function public.admin_reset_task(p_task uuid, p_new_deadline timestamptz default null) returns void
language plpgsql security definer set search_path = public as $$
declare ttl text;
begin
  if not public.is_superadmin() then raise exception 'Superadmin only'; end if;
  select title into ttl from public.tasks where id = p_task;
  if ttl is null then raise exception 'Task not found'; end if;
  delete from public.quality_ratings where assignment_id in (select id from public.task_assignments where task_id = p_task);
  delete from public.task_messages   where assignment_id in (select id from public.task_assignments where task_id = p_task);
  delete from public.task_extensions where assignment_id in (select id from public.task_assignments where task_id = p_task);
  update public.task_assignments
     set status = 'in_progress', submitted_at = null, submit_note = '', revisions = 0, reviewed_at = null,
         start_at    = case when p_new_deadline is null then coalesce(orig_start_at, start_at) else now() end,
         deadline_at = case when p_new_deadline is null then coalesce(orig_deadline_at, deadline_at) else p_new_deadline end
   where task_id = p_task;
  perform public.log_activity('task_reset', 'task', p_task, p_task, null, null, 'Reset task "' || ttl || '" to a fresh state');
end $$;

create or replace function public.admin_set_password(p_user uuid, p_password text) returns void
language plpgsql security definer set search_path = public, extensions, auth as $$
begin
  if not public.is_superadmin() then raise exception 'Superadmin only'; end if;
  if length(coalesce(p_password, '')) < 6 then raise exception 'Password must be at least 6 characters'; end if;
  update auth.users set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now() where id = p_user;
  if not found then raise exception 'User not found'; end if;
  perform public.log_activity('password_reset', 'user', p_user, null, null, p_user, 'Reset the password of ' || public.pname(p_user));
end $$;

revoke all on function public.save_self_assessment(uuid,date,text,text,text,jsonb,text,text,text,boolean) from public, anon;
revoke all on function public.save_sup_assessment(uuid,date,uuid,jsonb,text,date,jsonb,boolean) from public, anon;
revoke all on function public.reopen_assessment(uuid,date,text,uuid) from public, anon;
revoke all on function public.admin_reset_task(uuid,timestamptz) from public, anon;
revoke all on function public.admin_set_password(uuid,text) from public, anon;
grant execute on function public.save_self_assessment(uuid,date,text,text,text,jsonb,text,text,text,boolean) to authenticated;
grant execute on function public.save_sup_assessment(uuid,date,uuid,jsonb,text,date,jsonb,boolean) to authenticated;
grant execute on function public.reopen_assessment(uuid,date,text,uuid) to authenticated;
grant execute on function public.admin_reset_task(uuid,timestamptz) to authenticated;
grant execute on function public.admin_set_password(uuid,text) to authenticated;

grant select, insert, update, delete on all tables in schema public to authenticated;
revoke insert, update, delete on public.activity_log from authenticated;
