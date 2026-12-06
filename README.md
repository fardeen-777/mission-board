# Performance Tracker

Task tracker with built-in performance scoring (completion rate, timeliness, quality on a 1-6 scale).

- `index.html` is the app (v0.7). It signs in and stores data in Supabase. The Supabase URL and publishable key are at the top of the script. The publishable key is public by design; never put the secret or service_role key in this file.
- `supabase/001_schema_v1.1.sql` creates tables and row-level security.
- `supabase/002_seed_users_v1.1.sql` creates test logins: odin (supervisor), tony, thor, loki. Password is the same as the username. Remove them before real use.
- `supabase/003_multi_assignee_v1.0.sql` adds multi-person tasks and member task requests. It deletes all existing tasks, so run it before real data is entered. Safe to re-run only on test data.
- `supabase/004_assessment_v1.0.sql` adds the monthly soft assessment (self and supervisor ratings, Part B and C text, sign-off). It keeps existing data and is safe to re-run. The rubric wording lives at the top of `index.html` (the `ASM` block).

## Supabase setup
1. Create a Supabase project.
2. SQL Editor: run 001, then 002, then 003, then 004.
3. Project Settings > API: copy the Project URL and the anon key into `.env` (see `.env.example`).
4. Authentication > Providers > Email: turn off "Confirm email" for the prototype.

Never commit `.env` or the service_role key.

## Hosting
GitHub Pages: repo Settings > Pages > Deploy from branch > main, root. The app opens at https://fardeen-777.github.io/mission-board/
