-- Performance Tracker: multi-assignee tasks, member requests, per-person scores, v1.0
-- Run after 001 and 002. WARNING: this deletes all existing tasks, ratings, messages and extensions
-- (test data only). Do not re-run it once real data exists.

drop table if exists public.task_extensions, public.task_messages, public.quality_ratings, public.task_assignments, public.tasks cascade;
drop function if exists public.can_see_task(uuid);
drop function if exists public.can_manage_task(uuid);
drop function if exists public.submit_task(uuid, text);

do $$ begin create type proposal_status as enum ('pending','approved','declined'); exception when duplicate_object then null; end $$;

-- A task is the shared work item. Supervisors create tasks; members can request them (proposal = 'pending').
create table public.tasks (
  id             uuid primary key default gen_random_uuid(),
  title          text not null,
  description    text not null default '',
  created_by     uuid not null references public.profiles(id),   -- the supervisor who owns the task
  proposed_by    uuid references public.profiles(id),            -- set when a member asked for it
  proposal       proposal_status not null default 'approved',
  decline_reason text not null default '',
  priority       priority_level not null default 'medium',       -- weights: low 20, medium 30, high 50 (applied in app)
  amount         integer not null check (amount >= 1),
  unit           duration_unit not null,
  created_at     timestamptz not null default now()
);

-- One row per person per task. Status, deadline, ratings and scores are separate for each person.
create table public.task_assignments (
  id            uuid primary key default gen_random_uuid(),
  task_id       uuid not null references public.tasks(id) on delete cascade,
  assignee_id   uuid not null references public.profiles(id),
  quality_on    boolean not null default false,
  start_at      timestamptz not null default now(),
  deadline_at   timestamptz not null,
  status        task_status not null default 'in_progress',
  submitted_at  timestamptz,
  submit_note   text not null default '',
  revisions     integer not null default 0,
  reviewed_at   timestamptz,
  unique (task_id, assignee_id)
);
create index task_assignments_assignee_idx on public.task_assignments(assignee_id);

create table public.quality_ratings (
  assignment_id uuid not null references public.task_assignments(id) on delete cascade,
  criterion     text not null check (criterion in ('accuracy','completeness','compliance','presentation','independence')),
  score         smallint not null check (score between 1 and 6),
  primary key (assignment_id, criterion)
);
create table public.task_messages (
  id            uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.task_assignments(id) on delete cascade,
  author_id     uuid not null default auth.uid() references public.profiles(id),
  body          text not null,
  created_at    timestamptz not null default now()
);
create table public.task_extensions (
  id            uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.task_assignments(id) on delete cascade,
  amount        integer not null check (amount >= 1),
  unit          duration_unit not null,
  created_by    uuid not null default auth.uid() references public.profiles(id),
  created_at    timestamptz not null default now()
);

-- Helper functions (security definer so policies never recurse)
create or replace function public.can_manage_task(tid uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.tasks t where t.id = tid and t.created_by = auth.uid()) $$;

create or replace function public.can_see_task(tid uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.tasks t where t.id = tid and (t.created_by = auth.uid() or t.proposed_by = auth.uid()))
       or exists (select 1 from public.task_assignments a where a.task_id = tid and a.assignee_id = auth.uid()) $$;

create or replace function public.can_manage_assignment(aid uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.task_assignments a join public.tasks t on t.id = a.task_id where a.id = aid and t.created_by = auth.uid()) $$;

create or replace function public.can_see_assignment(aid uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.task_assignments a join public.tasks t on t.id = a.task_id
                   where a.id = aid and (a.assignee_id = auth.uid() or t.created_by = auth.uid())) $$;

-- Members submit through this function, so they can change nothing else.
create or replace function public.submit_assignment(p_assignment uuid, p_note text default '') returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.task_assignments
     set status = 'submitted', submitted_at = now(), submit_note = coalesce(p_note, '')
   where id = p_assignment and assignee_id = auth.uid() and status in ('in_progress','revision');
  if not found then raise exception 'Task not found or not open for submission'; end if;
end $$;

-- Names of the other people on the tasks the caller can see (shows "shared with" in the app).
create or replace function public.task_team() returns table(task_id uuid, username text, full_name text)
language sql stable security definer set search_path = public as $$
  select a.task_id, p.username, p.full_name
    from public.task_assignments a join public.profiles p on p.id = a.assignee_id
   where a.assignee_id <> auth.uid() and public.can_see_task(a.task_id)
$$;
revoke all on function public.submit_assignment(uuid, text) from public, anon;
revoke all on function public.task_team() from public, anon;
grant execute on function public.submit_assignment(uuid, text) to authenticated;
grant execute on function public.task_team() to authenticated;

-- Teammates (same manager) can see each other's names.
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or manager_id = auth.uid() or id = public.my_manager()
         or (manager_id is not null and manager_id = public.my_manager()));

alter table public.tasks            enable row level security;
alter table public.task_assignments enable row level security;
alter table public.quality_ratings  enable row level security;
alter table public.task_messages    enable row level security;
alter table public.task_extensions  enable row level security;

create policy tasks_read on public.tasks for select to authenticated using (public.can_see_task(id));
create policy tasks_insert_supervisor on public.tasks for insert to authenticated
  with check (public.is_supervisor() and created_by = auth.uid() and proposed_by is null and proposal = 'approved');
create policy tasks_insert_member on public.tasks for insert to authenticated
  with check (not public.is_supervisor() and proposed_by = auth.uid() and proposal = 'pending' and created_by = public.my_manager());
create policy tasks_update on public.tasks for update to authenticated
  using (created_by = auth.uid()) with check (created_by = auth.uid());
create policy tasks_delete on public.tasks for delete to authenticated
  using (created_by = auth.uid() or (proposed_by = auth.uid() and proposal = 'pending'));

create policy assignments_read on public.task_assignments for select to authenticated
  using (assignee_id = auth.uid() or public.can_manage_task(task_id));
create policy assignments_insert on public.task_assignments for insert to authenticated
  with check (public.can_manage_task(task_id) and public.manages(assignee_id));
create policy assignments_update on public.task_assignments for update to authenticated
  using (public.can_manage_task(task_id)) with check (public.can_manage_task(task_id) and public.manages(assignee_id));
create policy assignments_delete on public.task_assignments for delete to authenticated
  using (public.can_manage_task(task_id));

create policy ratings_read on public.quality_ratings for select to authenticated using (public.can_see_assignment(assignment_id));
create policy ratings_write on public.quality_ratings for all to authenticated
  using (public.can_manage_assignment(assignment_id)) with check (public.can_manage_assignment(assignment_id));
create policy messages_read on public.task_messages for select to authenticated using (public.can_see_assignment(assignment_id));
create policy messages_insert on public.task_messages for insert to authenticated
  with check (public.can_manage_assignment(assignment_id) and author_id = auth.uid());
create policy extensions_read on public.task_extensions for select to authenticated using (public.can_see_assignment(assignment_id));
create policy extensions_insert on public.task_extensions for insert to authenticated
  with check (public.can_manage_assignment(assignment_id) and created_by = auth.uid());

grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
