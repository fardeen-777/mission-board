# Performance Tracker

Task tracker with built-in performance scoring (completion rate, timeliness, quality on a 1-6 scale) and a monthly soft assessment, used by the Head Office HRM team.

- `index.html` is the app (v1.1). It is built from `src/` by `sh build.sh`; edit the parts in `src/`, rebuild, commit both. It signs in and stores data in Supabase. The Supabase URL and publishable key are at the top of `src/04_api.js`. The publishable key is public by design; never put the secret or service_role key in the app.
- `supabase/` holds the numbered migrations (below). `tests/` holds the browser test suite (see `tests/README.md`).

## Database run order
Run these in the Supabase SQL Editor, in order. Each is safe to re-run on a project that already has data unless noted.

| File | Purpose |
|---|---|
| `001_schema_v1.1.sql` | Tables and row-level security |
| `002_seed_users_v1.1.sql` | Four test logins (odin, tony, thor, loki). Remove them before real use. Do not re-run after the real seed |
| `003_multi_assignee_v1.0.sql` | Multi-person tasks and member requests. Deletes existing tasks, so run it before real data |
| `004_assessment_v1.0.sql` | Monthly soft assessment |
| `005_hrm_team_v1.0.sql` | Superadmin role, two supervisors, bin, activity log, task reset, password reset |
| `006_features_v1.0.sql` | Blind ratings, settings, assessment window, working calendar, old and new values in the activity log, dependencies, recurring tasks, password-change flag |
| `007_teams_approvals_v1.0.sql` | Teams (HRM, Asgard), team-scoped access, supervisor approve/edit/reject of member requests, rejected and deleted tab, 3-working-day supervisor response clock and the `task_decisions` log |
| `008_kpis_v1.0.sql` | KPIs per person (what each tracks: time, quantity, quality; weight) and links from tasks to KPIs |
| `009_kpi_rollup_v1.0.sql` | A member KPI can feed a supervisor KPI; the supervisor KPI scores from the KPIs that feed it |
| local seed | `HRM_seed_users_v1.2.sql`: the 21 real accounts. Generated outside the repository (staff IDs and initial passwords), listed in `.gitignore`. Never commit it. Run it after 007 |
| local seed | `Asgard_seed_users_v1.0.sql`: test team Asgard (odin supervisor; thor, loki, hella, hulk members; password = username). Also kept out of the repository. Delete the team before real use |

## What the app does
- Roles: superadmin (Fardeen, also a rated team member), two supervisors (Zahir, Tanvir) who manage and rate everyone, team members.
- Tasks: priority weights, working-day deadlines (weekends and holidays skipped; hours count 8 to 5 with lunch), several people per task each scored separately, quality scoring per task, member requests, dependencies ("starts after"), repeating tasks, bin and restore, full history.
- Monthly assessment: 10 criteria 0 to 6 by self and by each supervisor, Part B and C, sign-off. Ratings are blind: a supervisor sees only their own column, and the employee sees none, until every supervisor has finalised. Differences of 2 or more between supervisors are flagged. Drafts autosave on the device.
- Superadmin: Overview (trends, CSV export per month, full JSON backup), Settings (working calendar and holidays, optional weighted monthly total, assessment window), Activity (every edit with old and new value), Pending (with a copy-able reminder list), password reset.
- Everyone is asked to choose their own password at first sign-in.

## Build and test
    sh build.sh                      # rebuilds index.html from src/
    python3 tests/ui_test.py         # browser tests against an in-memory fake of Supabase

## Supabase setup
1. Create a Supabase project.
2. SQL Editor: run 001 to 009 in order, then the two local seeds (HRM, then Asgard).
3. Project Settings > API: note the Project URL and the publishable key (already set in `src/04_api.js` for the live project).
4. Authentication > Providers > Email: turn off "Confirm email".

Never commit `.env`, the service_role key, or the local seed.

## Hosting
GitHub Pages: repo Settings > Pages > Deploy from branch > main, root. The app opens at https://fardeen-777.github.io/mission-board/
