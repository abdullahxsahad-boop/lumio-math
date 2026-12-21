-- Migration: Excel (.xlsx) Backup & Restore Control Plane + Private Storage
-- Safe additive migration: preserves all existing tables, rows, and UUIDs.

-- 1. Extend backup_runs for Excel (.xlsx) artifacts & academic-year scoping
alter table public.backup_runs
  drop constraint if exists backup_runs_backup_type_check;

alter table public.backup_runs
  add constraint backup_runs_backup_type_check
  check (backup_type in ('full', 'academic_year', 'safety', 'incremental'));

alter table public.backup_runs
  add column if not exists academic_year_id uuid references public.academic_years(id) on delete set null,
  add column if not exists storage_bucket text,
  add column if not exists storage_path text,
  add column if not exists file_size_bytes bigint,
  add column if not exists idempotency_key text unique,
  add column if not exists table_counts jsonb not null default '{}'::jsonb;

create index if not exists idx_backup_runs_school_year
  on public.backup_runs (school_id, academic_year_id, started_at desc);

-- 2. Extend restore_runs with conflict count & preview summary
alter table public.restore_runs
  add column if not exists conflict_count integer not null default 0,
  add column if not exists preview_summary jsonb not null default '{}'::jsonb;

-- 3. Immutable Audit Log table for Backup & Restore operations
create table if not exists public.backup_audit_logs (
  audit_id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  academic_year_id uuid references public.academic_years(id) on delete set null,
  action_type text not null check (action_type in ('backup_create', 'backup_download', 'restore_preview', 'restore_confirm', 'scheduled_backup')),
  backup_id uuid,
  restore_id uuid,
  actor_profile_id uuid references public.profiles(id) on delete set null,
  actor_label text not null, -- เช่น Admin ID หรือ 'SCHEDULER_2300_BKK'
  status text not null check (status in ('pending', 'running', 'success', 'failed')),
  details jsonb not null default '{}'::jsonb,
  error_summary text,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint backup_audit_error_len check (error_summary is null or length(error_summary) <= 2000)
);

create index if not exists idx_backup_audit_school_time
  on public.backup_audit_logs (school_id, started_at desc);

alter table public.backup_audit_logs enable row level security;
revoke all on public.backup_audit_logs from public, anon, authenticated;
grant all on public.backup_audit_logs to service_role;

-- 4. Private Storage Bucket for .xlsx backups (no public access)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'lumio-backups',
  'lumio-backups',
  false,
  52428800, -- 50 MB max per backup file
  array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']
)
on conflict (id) do update
set public = false,
    file_size_limit = 52428800,
    allowed_mime_types = array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];

-- Restrict storage.objects in lumio-backups strictly to service_role (Edge Functions handle Admin auth & signed URLs)
drop policy if exists "lumio_backups_no_direct_client_access" on storage.objects;
create policy "lumio_backups_no_direct_client_access" on storage.objects
  as restrictive
  for all
  to authenticated, anon
  using (bucket_id <> 'lumio-backups')
  with check (bucket_id <> 'lumio-backups');
