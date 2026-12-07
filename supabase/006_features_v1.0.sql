-- Performance Tracker: features, v1.0
-- Run after 001 to 005. Safe to re-run. Contains no personal data.
--
--   * Blind ratings: a supervisor sees only their own rating until both have finalised.
--     The employee sees the supervisor ratings and feedback only after both have finalised.
--   * Part C feedback moves to its own table so the same rule applies to it.
--   * Activity log keeps old and new values for every changed score and edited text.
--   * Settings table (working days, holidays, working hours, monthly weights, assessment window).
--   * Assessment window enforced by the database.
--   * Recurring tasks and task dependencies.
--   * Password change: profiles.pw_changed, mark_password_changed().

-- 1. Password-change tracking ---------------------------------------------------------------
alter table public.profiles add column if not exists pw_changed boolean not null default false;

create or replace function public.mark_password_changed() returns void
language sql security definer set search_path = public as
$$ update public.profiles set pw_changed = true where id = auth.uid() $$;

create or replace function public.admin_set_password(p_user uuid, p_password text) returns void
language plpgsql security definer set search_path = public, extensions, auth as $$
begin
  if not public.is_superadmin() then raise exception 'Superadmin only'; end if;
  if length(coalesce(p_password, '')) < 6 then raise exception 'Password must be at least 6 characters'; end if;
  update auth.users set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now() where id = p_user;
  if not found then raise exception 'User not found'; end if;
  update public.profiles set pw_changed = false where id = p_user;
  perform public.log_activity('password_reset', 'user', p_user, null, null, p_user, 'Reset the password of ' || public.pname(p_user));
end $$;

-- 2. Settings -------------------------------------------------------------------------------
create table if not exists public.app_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id)
);
alter table public.app_settings enable row level security;
drop policy if exists settings_read on public.app_settings;
drop policy if exists settings_write on public.app_settings;
create policy settings_read  on public.app_settings for select to authenticated using (true);
create policy settings_write on public.app_settings for all to authenticated using (public.is_superadmin()) with check (public.is_superadmin());

-- Defaults. Review the holiday list: Eid and other moving dates must be added by the superadmin.
insert into public.app_settings(key, value) values
 ('work', '{"on":true,"weekend":[5,6],"start":8,"end":17,"lunchStart":13,"lunchHours":1,"holidays":[
    {"d":"2026-12-16","n":"Victory Day"},{"d":"2026-12-25","n":"Christmas Day"},
    {"d":"2027-02-21","n":"International Mother Language Day"},{"d":"2027-03-26","n":"Independence Day"},
    {"d":"2027-04-14","n":"Pohela Boishakh"},{"d":"2027-05-01","n":"May Day"},
    {"d":"2027-12-16","n":"Victory Day"},{"d":"2027-12-25","n":"Christmas Day"}]}'::jsonb),
 ('monthly', '{"enabled":false,"tasks":50,"soft":50}'::jsonb),
 ('window',  '{"enabled":false,"open":1,"close":7}'::jsonb)
on conflict (key) do nothing;

-- 3. Assessment window ----------------------------------------------------------------------
create or replace function public.assert_window(p_month date) returns void
language plpgsql stable security definer set search_path = public as $$
declare w jsonb; ws date; we date; today date := (now() at time zone 'Asia/Dhaka')::date;
begin
  if public.is_superadmin() then return; end if;
  select value into w from public.app_settings where key = 'window';
  if w is null or coalesce((w->>'enabled')::boolean, false) = false then
    if p_month > date_trunc('month', today)::date then raise exception 'You cannot assess a future month'; end if;
    return;
  end if;
  ws := (p_month + interval '1 month')::date + ((w->>'open')::int - 1);
  we := (p_month + interval '1 month')::date + ((w->>'close')::int - 1);
  if today < ws or today > we then
    raise exception 'Assessments for % are open from % to %', to_char(p_month, 'Mon YYYY'), to_char(ws, 'DD Mon YYYY'), to_char(we, 'DD Mon YYYY');
  end if;
end $$;

-- 4. Part C feedback in its own table -------------------------------------------------------
create table if not exists public.assessment_feedback (
  assessment_id uuid primary key references public.assessments(id) on delete cascade,
  c1 text not null default '', c2 text not null default '', c3 text not null default '', c4 text not null default '',
  c_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'assessments' and column_name = 'c1') then
    insert into public.assessment_feedback(assessment_id, c1, c2, c3, c4, c_by)
      select id, coalesce(c1,''), coalesce(c2,''), coalesce(c3,''), coalesce(c4,''), c_by from public.assessments
      where coalesce(c1,'') <> '' or coalesce(c2,'') <> '' or coalesce(c3,'') <> '' or coalesce(c4,'') <> ''
    on conflict (assessment_id) do nothing;
  end if;
end $$;

-- helpers
create or replace function public.all_sups_signed(aid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where role = 'supervisor')
     and not exists (select 1 from public.profiles p where p.role = 'supervisor'
                      and not exists (select 1 from public.assessment_ratings r
                                       where r.assessment_id = aid and r.supervisor_id = p.id and r.signed_at is not null)) $$;

create or replace function public.jdiff(a jsonb, b jsonb) returns jsonb
language sql immutable as $$
  select coalesce(jsonb_object_agg(k, jsonb_build_object('from', a->k, 'to', b->k)), '{}'::jsonb)
    from (select jsonb_object_keys(coalesce(a, '{}'::jsonb) || coalesce(b, '{}'::jsonb)) as k) s
   where (a->k) is distinct from (b->k) $$;

create or replace function public.jdiff_text(d jsonb, lbl text) returns text
language sql immutable as $$
  select coalesce(string_agg(lbl || e.key || ' ' || coalesce(e.value->>'from', '–') || '→' || coalesce(e.value->>'to', '–'), ', ' order by e.key::int), '')
    from jsonb_each(d) e $$;

-- Read rules. Admin has full access through the sa_all_* policies.
alter table public.assessment_feedback enable row level security;
drop policy if exists feedback_read on public.assessment_feedback;
drop policy if exists sa_all_feedback on public.assessment_feedback;
create policy feedback_read on public.assessment_feedback for select to authenticated
  using (exists (select 1 from public.assessments a where a.id = assessment_id and a.deleted_at is null
                  and (public.is_supervisor() or (a.employee_id = auth.uid() and public.all_sups_signed(a.id)))));
create policy sa_all_feedback on public.assessment_feedback for all to authenticated using (public.is_superadmin()) with check (public.is_superadmin());

drop policy if exists ratings_a_read on public.assessment_ratings;
create policy ratings_a_read on public.assessment_ratings for select to authenticated
  using (exists (select 1 from public.assessments a where a.id = assessment_id and a.deleted_at is null
                  and ( (public.is_supervisor() and (supervisor_id = auth.uid() or public.all_sups_signed(a.id)))
                     or (a.employee_id = auth.uid() and public.all_sups_signed(a.id)) )));

-- Status only (no scores): lets the app show "Awaiting supervisors (1 of 2)" without revealing ratings.
create or replace function public.rating_status() returns table(assessment_id uuid, supervisor_id uuid, has_scores boolean, signed_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.assessment_id, r.supervisor_id,
         case when public.is_supervisor() then (select count(*) from jsonb_object_keys(r.scores)) > 0 else false end,
         r.signed_at
    from public.assessment_ratings r join public.assessments a on a.id = r.assessment_id
   where a.deleted_at is null and (public.is_supervisor() or a.employee_id = auth.uid()) $$;

-- Save functions (replace the 005 versions): window check and feedback table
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
  perform public.assert_window(p_month);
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

drop function if exists public.save_sup_assessment(uuid,date,uuid,jsonb,text,date,jsonb,boolean);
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
  perform public.assert_window(p_month);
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
    insert into public.assessment_feedback as f (assessment_id, c1, c2, c3, c4, c_by)
    values (aid, coalesce(p_c->>'c1',''), coalesce(p_c->>'c2',''), coalesce(p_c->>'c3',''), coalesce(p_c->>'c4',''), auth.uid())
    on conflict (assessment_id) do update
       set c1 = coalesce(p_c->>'c1', f.c1), c2 = coalesce(p_c->>'c2', f.c2), c3 = coalesce(p_c->>'c3', f.c3), c4 = coalesce(p_c->>'c4', f.c4),
           c_by = auth.uid(), updated_at = now();
  end if;
end $$;

-- 5. Activity log: actor role, and old/new values -------------------------------------------
alter table public.activity_log add column if not exists actor_role text;

create or replace function public.log_activity(p_action text, p_entity text, p_entity_id uuid, p_task uuid, p_assignment uuid,
                                               p_subject uuid, p_summary text, p_details jsonb default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.activity_log(actor_id, actor_name, actor_role, action, entity, entity_id, task_id, assignment_id, subject_id, summary, details)
  values (auth.uid(), case when auth.uid() is null then 'System' else public.pname(auth.uid()) end,
          (select role from public.profiles where id = auth.uid()),
          p_action, p_entity, p_entity_id, p_task, p_assignment, p_subject, p_summary, p_details);
end $$;
revoke all on function public.log_activity(text,text,uuid,uuid,uuid,uuid,text,jsonb) from public, anon, authenticated;

create or replace function public.trg_log_assessments() returns trigger language plpgsql security definer set search_path = public as $$
declare who text; mon text; d jsonb; tx jsonb;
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
    end if;
    d := public.jdiff(old.self_scores, new.self_scores);
    tx := public.jdiff(jsonb_build_object('b1', old.b1, 'b2', old.b2, 'b3', old.b3, 'emp_code', old.emp_code, 'designation', old.designation, 'department', old.department),
                       jsonb_build_object('b1', new.b1, 'b2', new.b2, 'b3', new.b3, 'emp_code', new.emp_code, 'designation', new.designation, 'department', new.department));
    if d <> '{}'::jsonb or tx <> '{}'::jsonb then
      perform public.log_activity('assessment_self_saved', 'assessment', new.id, null, null, new.employee_id,
        'Saved the self-assessment of ' || who || ' for ' || mon || case when d <> '{}'::jsonb then ': ' || public.jdiff_text(d, 'Q') else '' end,
        jsonb_build_object('scores', d, 'text', tx));
    end if;
  end if;
  return null;
end $$;

create or replace function public.trg_log_feedback() returns trigger language plpgsql security definer set search_path = public as $$
declare emp uuid; mon text; tx jsonb;
begin
  select a.employee_id, to_char(a.month, 'Mon YYYY') into emp, mon from public.assessments a where a.id = new.assessment_id;
  tx := public.jdiff(case when tg_op = 'UPDATE' then jsonb_build_object('c1', old.c1, 'c2', old.c2, 'c3', old.c3, 'c4', old.c4)
                          else jsonb_build_object('c1', '', 'c2', '', 'c3', '', 'c4', '') end,
                     jsonb_build_object('c1', new.c1, 'c2', new.c2, 'c3', new.c3, 'c4', new.c4));
  if tx <> '{}'::jsonb then
    perform public.log_activity('assessment_feedback', 'assessment', new.assessment_id, null, null, emp,
      'Wrote supervisor feedback for ' || public.pname(emp) || ' (' || mon || ')', jsonb_build_object('text', tx));
  end if;
  return null;
end $$;
drop trigger if exists log_feedback on public.assessment_feedback;
create trigger log_feedback after insert or update on public.assessment_feedback for each row execute function public.trg_log_feedback();

create or replace function public.trg_log_arating() returns trigger language plpgsql security definer set search_path = public as $$
declare emp uuid; mon text; who text; sup text; sold timestamptz; d jsonb;
begin
  select a.employee_id, to_char(a.month, 'Mon YYYY') into emp, mon from public.assessments a where a.id = new.assessment_id;
  who := public.pname(emp); sup := public.pname(new.supervisor_id);
  d := public.jdiff(case when tg_op = 'UPDATE' then old.scores else '{}'::jsonb end, new.scores);
  if d <> '{}'::jsonb then
    perform public.log_activity('assessment_rated', 'assessment', new.assessment_id, null, null, emp,
      sup || ' rated ' || who || ' for ' || mon || ': ' || public.jdiff_text(d, 'Q'),
      jsonb_build_object('supervisor', sup, 'scores', d));
  end if;
  if tg_op = 'INSERT' then sold := null; else sold := old.signed_at; end if;
  if new.signed_at is distinct from sold then
    perform public.log_activity(case when new.signed_at is null then 'assessment_sup_reopened' else 'assessment_sup_finalised' end, 'assessment', new.assessment_id, null, null, emp,
      case when new.signed_at is null then sup || ' reopened the rating of ' || who || ' for ' || mon else sup || ' finalised the rating of ' || who || ' for ' || mon end);
  end if;
  return null;
end $$;

-- Quality ratings on tasks
create or replace function public.trg_log_quality() returns trigger language plpgsql security definer set search_path = public as $$
declare aid uuid; tid uuid; ttl text; emp uuid; crit text; fromv text; tov text;
begin
  if tg_op = 'DELETE' then aid := old.assignment_id; crit := old.criterion; fromv := old.score::text; tov := null;
  elsif tg_op = 'INSERT' then aid := new.assignment_id; crit := new.criterion; fromv := null; tov := new.score::text;
  else
    if new.score is not distinct from old.score then return null; end if;
    aid := new.assignment_id; crit := new.criterion; fromv := old.score::text; tov := new.score::text;
  end if;
  select a.task_id, t.title, a.assignee_id into tid, ttl, emp from public.task_assignments a join public.tasks t on t.id = a.task_id where a.id = aid;
  if tid is null then return null; end if;
  perform public.log_activity('quality_rated', 'rating', aid, tid, aid, emp,
    'Quality rating "' || crit || '" for ' || public.pname(emp) || ' on "' || ttl || '": ' || coalesce(fromv, '–') || '→' || coalesce(tov, '–'),
    jsonb_build_object('criterion', crit, 'from', fromv, 'to', tov));
  return null;
end $$;
drop trigger if exists log_quality on public.quality_ratings;
create trigger log_quality after insert or update or delete on public.quality_ratings for each row execute function public.trg_log_quality();

-- Drop the old Part C columns now that nothing refers to them
alter table public.assessments drop column if exists c1;
alter table public.assessments drop column if exists c2;
alter table public.assessments drop column if exists c3;
alter table public.assessments drop column if exists c4;
alter table public.assessments drop column if exists c_by;

-- 6. Dependencies and recurring tasks -------------------------------------------------------
alter table public.task_assignments add column if not exists blocked boolean not null default false;

create table if not exists public.task_deps (
  task_id    uuid not null references public.tasks(id) on delete cascade,
  depends_on uuid not null references public.tasks(id) on delete cascade,
  primary key (task_id, depends_on),
  check (task_id <> depends_on)
);
alter table public.task_deps enable row level security;
drop policy if exists deps_read on public.task_deps;
drop policy if exists deps_write on public.task_deps;
drop policy if exists sa_all_deps on public.task_deps;
create policy deps_read  on public.task_deps for select to authenticated using (public.can_see_task(task_id));
create policy deps_write on public.task_deps for all to authenticated using (public.can_manage_task(task_id)) with check (public.can_manage_task(task_id));
create policy sa_all_deps on public.task_deps for all to authenticated using (public.is_superadmin()) with check (public.is_superadmin());

-- Prerequisite titles and whether they are done, for the tasks the caller can see (members cannot read other people's tasks).
create or replace function public.task_prereqs() returns table(task_id uuid, depends_on uuid, title text, done boolean)
language sql stable security definer set search_path = public as $$
  select d.task_id, d.depends_on, t.title,
         (exists (select 1 from public.task_assignments a where a.task_id = d.depends_on)
          and not exists (select 1 from public.task_assignments a where a.task_id = d.depends_on and a.status not in ('completed','partial')))
    from public.task_deps d join public.tasks t on t.id = d.depends_on
   where public.can_see_task(d.task_id) and t.deleted_at is null $$;

create or replace function public.submit_assignment(p_assignment uuid, p_note text default '') returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.task_assignments a
     set status = 'submitted', submitted_at = now(), submit_note = coalesce(p_note, '')
   where a.id = p_assignment and a.assignee_id = auth.uid() and a.status in ('in_progress','revision') and not a.blocked
     and exists (select 1 from public.tasks t where t.id = a.task_id and t.deleted_at is null);
  if not found then raise exception 'Task not found, not open for submission, or still waiting for an earlier task'; end if;
end $$;

alter table public.tasks add column if not exists recurrence_id uuid;
create table if not exists public.task_recurrences (
  id            uuid primary key default gen_random_uuid(),
  template_task uuid not null references public.tasks(id) on delete cascade,
  every         integer not null check (every >= 1),
  unit          text not null check (unit in ('days','weeks','months')),
  next_on       date not null,
  ends_on       date,
  active        boolean not null default true,
  created_by    uuid not null default auth.uid() references public.profiles(id),
  created_at    timestamptz not null default now()
);
alter table public.task_recurrences enable row level security;
drop policy if exists rec_all on public.task_recurrences;
drop policy if exists sa_all_rec on public.task_recurrences;
create policy rec_all on public.task_recurrences for all to authenticated using (public.is_supervisor()) with check (public.is_supervisor());
create policy sa_all_rec on public.task_recurrences for all to authenticated using (public.is_superadmin()) with check (public.is_superadmin());

-- Whoever opens the app first claims a due run; the others get false, so a run is never created twice.
create or replace function public.claim_recurrence(p_id uuid, p_next date) returns boolean
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.is_supervisor() then return false; end if;
  update public.task_recurrences set next_on = p_next
   where id = p_id and active and next_on <= (now() at time zone 'Asia/Dhaka')::date and (ends_on is null or ends_on >= (now() at time zone 'Asia/Dhaka')::date);
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- 7. Grants ----------------------------------------------------------------------------------
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke insert, update, delete on public.activity_log from authenticated;
revoke all on function public.mark_password_changed() from public, anon;
revoke all on function public.rating_status() from public, anon;
revoke all on function public.task_prereqs() from public, anon;
revoke all on function public.claim_recurrence(uuid,date) from public, anon;
revoke all on function public.save_self_assessment(uuid,date,text,text,text,jsonb,text,text,text,boolean) from public, anon;
revoke all on function public.save_sup_assessment(uuid,date,uuid,jsonb,text,date,jsonb,boolean) from public, anon;
grant execute on function public.mark_password_changed() to authenticated;
grant execute on function public.rating_status() to authenticated;
grant execute on function public.task_prereqs() to authenticated;
grant execute on function public.claim_recurrence(uuid,date) to authenticated;
grant execute on function public.save_self_assessment(uuid,date,text,text,text,jsonb,text,text,text,boolean) to authenticated;
grant execute on function public.save_sup_assessment(uuid,date,uuid,jsonb,text,date,jsonb,boolean) to authenticated;
