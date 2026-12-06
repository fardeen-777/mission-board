# Mission Board

Task tracker with built-in performance scoring (completion rate, timeliness, quality on a 1-6 scale).

- `index.html` is the prototype (v0.2). It runs on browser storage only.
- `supabase/001_schema_v1.0.sql` creates tables and row-level security.
- `supabase/002_seed_users_v1.0.sql` creates test logins: odin (supervisor), tony, thor, loki. Password is the same as the username. Remove them before real use.

## Supabase setup
1. Create a Supabase project.
2. SQL Editor: run 001, then 002.
3. Project Settings > API: copy the Project URL and the anon key into `.env` (see `.env.example`).
4. Authentication > Providers > Email: turn off "Confirm email" for the prototype.

Never commit `.env` or the service_role key.
