# LUMIO / Work Brief — 3-Step Production Improvement

## Phase 1 — Dependency + Security
- Keep `exceljs@4.4.0` (tested read/write roundtrip); do not downgrade to `1.7.0`.
- Add package overrides for `unzipper@^0.12.5` and `uuid@^11.1.1` (already in package.json).
- Add `unzipper` to package-lock, rerun `npm audit`, and confirm Excel export/import/build tests.
- Audit the local Excel server: exact Origin allowlist (already in modified worktree), no wildcard CORS, loopback only, 10MB size limit, and validate DB shape before writes.

## Phase 2 — Supabase Save Queue (worktree changes already present)
- Keep pagination helper `fetchAllPages()` and serial queue `createSerialQueue()`.
- Add unit tests for 0, 1, 1001 rows and queue recovery after rejection.
- Keep `saveError` visible in App for all roles (not console-only).
- Serialize quiz draft and saveDatabase; await quiz-draft queue before submit.
- Prevent auth epoch resurrection after logout (already guarded in modified worktree).
- Add retry for transient network failures (2 retries, backoff) instead of losing edits.

## Phase 3 — Real School Data Import
- Do not run `server/simulateData.mjs` against production; keep it for demo only.
- Use `docs/phase-8.3-supabase-setup.md` and real Excel template.
- Import with `school code + academic year + grades + classrooms + students + teachers` from the real backup.
- Validate every file: required sheets, IDs/foreign keys, duplicate join codes/student codes,
  grade/classroom school-year consistency, no invalid numeric values.
- Use a new Supabase staging project, dry-run, then review a 6-row sample, then full import.

## Acceptance Criteria
- `npm audit` reports 0 High/Critical in project dependencies.
- `npm test` passes all test files.
- `tsc --noEmit` and `npm run build` pass.
- Saving 130+ rows, 1001+ rows, and network failure is tested.
- Real-school Excel import has preview, validation, safety backup and Admin-only confirmation.
