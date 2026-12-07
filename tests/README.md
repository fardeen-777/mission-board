# Tests

`ui_test.py` drives the real app in a headless browser against `fake_supabase.js`, an in-memory stand-in for Supabase
that mimics the row-level-security rules and RPC functions of migrations 001 to 006. No network and no real data.

    pip install playwright && playwright install chromium
    sh build.sh
    python3 tests/ui_test.py            # tests index.html; prints PASS/FAIL per check and a final count

It covers: working-day deadline maths, password prompt, request and approval, dependencies, recurring tasks, blind ratings
(supervisor sees only own column, employee sees none until both finalise), disagreement flag, autosave restore, team table,
overview, CSV and JSON export, settings, activity history with old and new values, in-app dialogs, assessment window and reminders.

The fake backend is a model, not the database. Changes to a migration need the same change in `fake_supabase.js`,
and the migration itself should be tried on a scratch Supabase project before production.
