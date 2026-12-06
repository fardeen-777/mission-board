-- Performance Tracker: monthly soft assessment (self + supervisor), v1.0
-- Run after 001, 002 and 003. Safe to re-run: it keeps existing assessments.
-- One row per employee per month. The employee fills the self scores and Part B;
-- the supervisor fills the supervisor scores and Part C.

create table if not exists public.assessments (
  id              uuid primary key default gen_random_uuid(),
  employee_id     uuid not null references public.profiles(id) on delete cascade,
  month           date not null check (month = date_trunc('month', month)::date),
  -- employee details (typed by the employee)
  emp_code        text not null default '',
  designation     text not null default '',
  department      text not null default '',
  -- supervisor details
  sup_designation text not null default '',
  review_date     date,
  -- Part A ratings: {"1":5,"2":4,...} criterion number -> score 0 to 6
  self_scores     jsonb not null default '{}'::jsonb,
  sup_scores      jsonb not null default '{}'::jsonb,
  -- Part B (employee) and Part C (supervisor)
  b1 text not null default '', b2 text not null default '', b3 text not null default '',
  c1 text not null default '', c2 text not null default '', c3 text not null default '', c4 text not null default '',
  emp_signed_at   timestamptz,
  sup_signed_at   timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (employee_id, month)
);

-- Scores must be an object with keys 1 to 10 and whole values 0 to 6.
create or replace function public.valid_scores(j jsonb) returns boolean
language sql immutable as $$
  select jsonb_typeof(j) = 'object' and not exists (
    select 1 from jsonb_each(j) e
     where e.key !~ '^([1-9]|10)$'
        or jsonb_typeof(e.value) <> 'number'
        or (e.value)::text !~ '^[0-6]$')
$$;
alter table public.assessments drop constraint if exists assessments_self_ok;
alter table public.assessments drop constraint if exists assessments_sup_ok;
alter table public.assessments add constraint assessments_self_ok check (public.valid_scores(self_scores));
alter table public.assessments add constraint assessments_sup_ok  check (public.valid_scores(sup_scores));

create or replace function public.touch_assessment() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;
drop trigger if exists assessments_touch on public.assessments;
create trigger assessments_touch before update on public.assessments
  for each row execute function public.touch_assessment();

-- Employees save their own half through this function, so they cannot touch the supervisor's half.
create or replace function public.save_my_assessment(
  p_month date, p_emp_code text, p_designation text, p_department text,
  p_scores jsonb, p_b1 text, p_b2 text, p_b3 text, p_submit boolean default false
) returns void
language plpgsql security definer set search_path = public as $$
declare cur public.assessments;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if p_month <> date_trunc('month', p_month)::date then raise exception 'Month must be the first day of a month'; end if;
  if p_month > date_trunc('month', now())::date then raise exception 'You cannot assess a future month'; end if;
  if not public.valid_scores(coalesce(p_scores, '{}'::jsonb)) then raise exception 'Scores must be whole numbers from 0 to 6'; end if;
  if p_submit and (select count(*) from jsonb_object_keys(coalesce(p_scores, '{}'::jsonb))) < 10 then
    raise exception 'Rate all 10 criteria before submitting';
  end if;
  select * into cur from public.assessments where employee_id = auth.uid() and month = p_month;
  if found and cur.emp_signed_at is not null then
    raise exception 'This assessment is already submitted. Ask your supervisor to reopen it.';
  end if;
  insert into public.assessments as a (employee_id, month, emp_code, designation, department, self_scores, b1, b2, b3, emp_signed_at)
  values (auth.uid(), p_month, coalesce(p_emp_code,''), coalesce(p_designation,''), coalesce(p_department,''),
          coalesce(p_scores,'{}'::jsonb), coalesce(p_b1,''), coalesce(p_b2,''), coalesce(p_b3,''),
          case when p_submit then now() end)
  on conflict (employee_id, month) do update
     set emp_code = excluded.emp_code, designation = excluded.designation, department = excluded.department,
         self_scores = excluded.self_scores, b1 = excluded.b1, b2 = excluded.b2, b3 = excluded.b3,
         emp_signed_at = excluded.emp_signed_at;
end $$;
revoke all on function public.save_my_assessment(date,text,text,text,jsonb,text,text,text,boolean) from public, anon;
grant execute on function public.save_my_assessment(date,text,text,text,jsonb,text,text,text,boolean) to authenticated;

-- Row-level security: employees read their own; supervisors read and write their team's.
alter table public.assessments enable row level security;
drop policy if exists assessments_read   on public.assessments;
drop policy if exists assessments_insert on public.assessments;
drop policy if exists assessments_update on public.assessments;
drop policy if exists assessments_delete on public.assessments;
create policy assessments_read on public.assessments for select to authenticated
  using (employee_id = auth.uid() or public.manages(employee_id));
create policy assessments_insert on public.assessments for insert to authenticated
  with check (public.is_supervisor() and public.manages(employee_id));
create policy assessments_update on public.assessments for update to authenticated
  using (public.is_supervisor() and public.manages(employee_id))
  with check (public.is_supervisor() and public.manages(employee_id));
create policy assessments_delete on public.assessments for delete to authenticated
  using (public.is_supervisor() and public.manages(employee_id));

grant select, insert, update, delete on public.assessments to authenticated;
