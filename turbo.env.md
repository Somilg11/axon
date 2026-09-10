# Why `globalEnv` in turbo.json lists what it lists

Turbo runs every task in **strict environment mode**: a variable reaches a task
only if it is named in `globalEnv` (or a task-level `env`). Anything else is
silently stripped — the task sees `undefined`, not an error.

That silence is the trap. `pnpm test` inside turbo sees a different environment
from `vitest run` in the same shell, so a suite can pass when run directly and
fail under `pnpm test` with no indication that an environment variable is the
cause. In CI it presented as row-level-security violations: `DIRECT_DATABASE_URL`
was stripped, the test harness fell back to the application role for fixture
creation, and Postgres refused the inserts.

Rule: any variable the tests, build, or generate steps read must be listed here.
Listing a variable hashes its _value_ into the cache key (not the value itself
into the cache), which is the behaviour we want — a changed database URL must
not replay a cached result.
