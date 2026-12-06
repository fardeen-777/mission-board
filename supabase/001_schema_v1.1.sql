-- Mission Board: schema and row-level security, v1.0
-- Run in Supabase: SQL Editor > New query > paste > Run. Safe to run more than once.

create extension if not exists pgcrypto;

do $$ begin create type user_role as enum ('supervisor','member'); exception when duplicate_object then null; end $$;
do $$ begin create type priority_level as enum ('low','medium','high'); exception when duplicate_object then null; end $$;
do $$ begin create type duration_unit as enum ('hours','days','weeks','months'); exception when duplicate_object then null; end $$;
do $$ begin create type task_status as enum ('in_progress','submitted','revision','completed','partial'); exception when duplicate_object then null; end $$;

-- People. manager_id is the hierarchy backbone (member -> supervisor).
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  username    text unique not null,
  full_name   text not null,
  role        user_role not null default 'member',
  manager_id  uuid references public.profiles(id),
  created_at  timestamptz not null default now()
);

create table if not exists public.tasks (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  description  text not null default '',
  assignee_id  uuid not null references public.profiles(id),
  created_by   uuid not null references public.profiles(id),
  priority     priority_level not null default 'medium',   -- weights: low 20, medium 30, high 50 (applied in app)
  amount       integer not null check (amount >= 1),
  unit         duration_unit not null,
  quality_on   boolean not null default false,
  start_at     timestamptz not null default now(),
  deadline_at  timestamptz not null,
  status       task_status not null default 'in_progress',
  submitted_at timestamptz,
  submit_note  text not null default '',
  revisions    integer not null default 0,
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists tasks_assignee_idx on public.tasks(assignee_id);
create index if not exists tasks_creator_idx  on public.tasks(created_by);

create table if not exists public.quality_ratings (
  task_id    uuid not null references public.tasks(id) on delete cascade,
  criterion  text not null check (criterion in ('accuracy','completeness','compliance','presentation','independence')),
  score      smallint not null check (score between 1 and 6),
  primary key (task_id, criterion)
);

create table if not exists public.task_messages (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.tasks(id) on delete cascade,
  author_id   uuid not null default auth.uid() references public.profiles(id),
  body        text not null,
  created_at  timestamptz not null default now()
);

create table if not exists public.task_extensions (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.tasks(id) on delete cascade,
  amount      integer not null check (amount >= 1),
  unit        duration_unit not null,
  created_by  uuid not null default auth.uid() references public.profiles(id),
  created_at  timestamptz not null default now()
);

-- Helper functions (security definer so policies never recurse into themselves)
create or replace function public.is_supervisor() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.profiles where id = auth.uid() and role = 'supervisor') $$;

create or replace function public.my_manager() returns uuid
language sql stable security definer set search_path = public as
$$ select manager_id from public.profiles where id = auth.uid() $$;

create or replace function public.manages(member uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.profiles where id = member and manager_id = auth.uid()) $$;

create or replace function public.can_see_task(tid uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.tasks t where t.id = tid and (t.assignee_id = auth.uid() or t.created_by = auth.uid())) $$;

create or replace function public.can_manage_task(tid uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.tasks t where t.id = tid and t.created_by = auth.uid()) $$;

-- Members submit through this function, so they can change nothing else on a task.
create or replace function public.submit_task(p_task uuid, p_note text default '') returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.tasks
     set status = 'submitted', submitted_at = now(), submit_note = coalesce(p_note, '')
   where id = p_task and assignee_id = auth.uid() and status in ('in_progress','revision');
  if not found then raise exception 'Task not found or not open for submission'; end if;
end $$;
revoke all on function public.submit_task(uuid, text) from public, anon;
grant execute on function public.submit_task(uuid, text) to authenticated;

-- Row-level security
alter table public.profiles        enable row level security;
alter table public.tasks           enable row level security;
alter table public.quality_ratings enable row level security;
alter table public.task_messages   enable row level security;
alter table public.task_extensions enable row level security;

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or manager_id = auth.uid() or id = public.my_manager());

drop policy if exists tasks_read on public.tasks;
create policy tasks_read on public.tasks for select to authenticated
  using (assignee_id = auth.uid() or created_by = auth.uid());
drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks for insert to authenticated
  with check (public.is_supervisor() and created_by = auth.uid() and public.manages(assignee_id));
drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks for update to authenticated
  using (created_by = auth.uid()) with check (created_by = auth.uid() and public.manages(assignee_id));
drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks for delete to authenticated
  using (created_by = auth.uid());

drop policy if exists ratings_read on public.quality_ratings;
create policy ratings_read on public.quality_ratings for select to authenticated using (public.can_see_task(task_id));
drop policy if exists ratings_write on public.quality_ratings;
create policy ratings_write on public.quality_ratings for all to authenticated
  using (public.can_manage_task(task_id)) with check (public.can_manage_task(task_id));

drop policy if exists messages_read on public.task_messages;
create policy messages_read on public.task_messages for select to authenticated using (public.can_see_task(task_id));
drop policy if exists messages_insert on public.task_messages;
create policy messages_insert on public.task_messages for insert to authenticated
  with check (public.can_manage_task(task_id) and author_id = auth.uid());

drop policy if exists extensions_read on public.task_extensions;
create policy extensions_read on public.task_extensions for select to authenticated using (public.can_see_task(task_id));
drop policy if exists extensions_insert on public.task_extensions;
create policy extensions_insert on public.task_extensions for insert to authenticated
  with check (public.can_manage_task(task_id) and created_by = auth.uid());

-- Table access for logged-in users (new Supabase projects do not grant this by default).
-- Row-level security above still decides which rows each person can see. anon gets nothing.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
