-- Mission Board: prototype login accounts, v1.0
-- TEST CREDENTIALS ONLY. Delete these users before real use.
--   odin  / odin  (supervisor)       odin@missionboard.local
--   tony  / tony  (member)           tony@missionboard.local
--   thor  / thor  (member)           thor@missionboard.local
--   loki  / loki  (member)           loki@missionboard.local
-- Run 001_schema_v1.0.sql first. Safe to run more than once.

do $$
declare
  r   record;
  uid uuid;
  em  text;
begin
  for r in
    select * from (values
      ('odin','Odin','supervisor'),
      ('tony','Tony','member'),
      ('thor','Thor','member'),
      ('loki','Loki','member')
    ) as v(uname, fname, urole)
  loop
    em := r.uname || '@missionboard.local';
    select id into uid from auth.users where email = em;

    if uid is null then
      uid := gen_random_uuid();
      insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change, email_change_token_new
      ) values (
        '00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em,
        crypt(r.uname, gen_salt('bf')), now(),
        '{"provider":"email","providers":["email"]}', '{}', now(), now(),
        '', '', '', ''
      );
      insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (
        gen_random_uuid(), uid, uid::text,
        jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true),
        'email', now(), now(), now()
      );
    end if;

    insert into public.profiles (id, username, full_name, role)
    values (uid, r.uname, r.fname, r.urole::user_role)
    on conflict (id) do nothing;
  end loop;

  update public.profiles
     set manager_id = (select id from public.profiles where username = 'odin')
   where role = 'member' and manager_id is null;
end $$;
