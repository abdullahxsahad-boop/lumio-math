# LUMIO Backup & Restore — scaffold status

## Current status

This repository is still a LocalStorage demo. The Supabase adapter does not connect to Supabase, and the Edge Functions in `supabase/functions` are security-gated entry-point scaffolds, not a working Google Sheets integration. They intentionally return an error instead of reporting a successful backup or restore.

Do not deploy a scheduler or describe this feature as active until the provider, preview, restore, verification, and failure recovery paths are implemented and tested against a Supabase project.

## Decisions recorded

- Supabase is the source of truth; Google Sheets is backup-only.
- Daily full backup target: 23:00, `Asia/Bangkok` (16:00 UTC).
- Restore strategy: merge/upsert by source key; no full replacement and no implicit deletes.
- Snapshot retention: indefinite; automatic deletion is disabled.
- Deletions: incremental delete events are recorded as tombstones in the protected outbox.
- Credential fields are excluded from backup payloads. In particular, `students.pin_hash` and all `profiles` rows are not exported.

Indefinite retention requires monitoring Google Drive storage and Google Sheets cell/file quotas. A future retention change must be explicitly approved; no cleanup job is included.

## Schema and data mapping

The migration `supabase/migrations/20261212000000_backup_restore_control_plane.sql` adds:

- `backup_outbox`: sanitized change events for incremental processing.
- `backup_runs`: metadata for full, incremental, and safety backups.
- `restore_runs`: metadata for Admin restore operations.
- Triggers for the tables present in `docs/supabase_schema.sql`, excluding `schools` and `profiles`.

The intended tabs are `Overview`, `Academic_Years`, `Grade_Levels`, `Classrooms`, `Teachers`, `Teacher_Grades`, `Teacher_Classrooms`, `Students`, `Lessons`, `Lesson_Classrooms`, `Questions`, `Quiz_Attempts`, `Student_Answers`, `Scores`, `Backup_Logs`, and `Restore_Logs`. The central spreadsheet is the manifest/current-state workbook named `LUMIO_DATABASE_BACKUP`; immutable daily snapshots should be stored as separate spreadsheets in a restricted Drive folder and indexed by `backup_id` in the manifest. This avoids overwriting historical snapshots and avoids creating an ever-growing tab per snapshot.

Current schema constraints affect recovery:

- `profiles` contains `auth_user_id` and is intentionally not backed up. Existing Auth users/profiles must be provisioned independently.
- `students.pin_hash` is required by the current table but is never exported or restored. Existing student records can only be updated while preserving the database credential; a missing student row cannot be recreated from a snapshot alone and must be reported for secure manual reprovisioning.
- Restoring any row whose foreign-key parent (including `profile_id`) is absent must fail validation or be reported as skipped; never fabricate the relation.
- `schools` is the tenant root and is not included in the snapshot. Configure one backup scope per school or add an explicit, reviewed tenant-migration design before enabling a multi-school restore.

## Edge Function scaffold

- `backup-worker`: accepts only the configured scheduler token and valid modes; currently refuses work because the Google Sheets provider is not implemented.
- `backup-admin`: checks the Supabase Auth bearer token and looks up the corresponding `profiles.role` server-side. Only Admins can read backup logs or request restore operations. Preview/restore intentionally fail closed until the provider and validation pipeline are implemented.
- Secrets are read only via Edge Function environment variables. Never add Service Role or Google private-key values to Vite variables, source files, or browser storage.

Expected server-side secrets before provider implementation:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `GOOGLE_SERVICE_ACCOUNT_EMAIL`
- `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`
- `GOOGLE_BACKUP_SPREADSHEET_ID`
- `GOOGLE_BACKUP_FOLDER_ID`
- `BACKUP_CRON_TOKEN`
- `APP_ORIGIN`

The Google spreadsheet and snapshot folder must be private and shared only with the service account. `supabase/config.toml` disables gateway JWT checks for these two functions because the functions perform their own server-side Admin or scheduler-token checks; do not remove those checks.

## Remaining work before production

1. Connect the app to a real Supabase project and complete Auth/profile provisioning; remove the LocalStorage fallback from production mode.
2. Deploy and test the migration against the exact live schema. Confirm required roles, RLS, triggers, and foreign keys before using it.
3. Implement a Google OAuth service-account token provider and private Drive/Sheets API adapter.
4. Implement idempotent current-state upserts, immutable daily snapshots, snapshot listing, checksums/count verification, bounded retries with backoff, and safe outbox acknowledgement.
5. Implement restore preview and validation (schema version, UUIDs, duplicates, FK graph, credential deny-list), then explicit confirmation and a safety full backup before any writes.
6. Implement transactional or resumable merge/upsert, post-restore verification, and audit logs. Preserve all current credential fields; never restore PIN/password hashes.
7. Configure Supabase Cron to invoke `backup-worker` daily at `0 16 * * *` UTC. Keep the job disabled until the worker returns verified results. Incremental worker invocation/queue retry policy also needs configuration.
8. Add automated SQL/Edge Function tests for cross-role access, credential exclusion, retries, duplicate delivery, FK failure, safety-backup failure, partial restore, and interrupted restore.

The Admin screen currently reports the feature as not connected and shows no fabricated backup history. The `npm run build` command validates only the Vite frontend; it does not compile or exercise Deno Edge Functions or PostgreSQL migrations.
