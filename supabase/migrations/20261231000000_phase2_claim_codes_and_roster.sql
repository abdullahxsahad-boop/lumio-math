-- Migration: Phase 2 — Roster Pre-seeding, One-time Claim Codes & join_code Impersonation Mitigation
-- Strictly additive & idempotent: ZERO existing student accounts or data are deleted.
-- Existing self-registered or admin-created students keep is_claimed = true automatically.

-- 1. Add optional claim-code columns on public.students (server-only, never exposed to client SELECT)
alter table public.students
  add column if not exists is_claimed boolean not null default true,
  add column if not exists claim_code_hash text,
  add column if not exists claim_code_expires_at timestamptz,
  add column if not exists claimed_at timestamptz;

-- Ensure claim_code_hash stays hidden from authenticated clients (column-level SELECT/UPDATE unchanged)
revoke select (claim_code_hash) on table public.students from public, anon, authenticated;
revoke update (is_claimed, claim_code_hash, claim_code_expires_at, claimed_at) on table public.students from public, anon, authenticated;

-- 2. Optional school-level setting to disable shared join_code open registration once roster CSV is imported
alter table public.schools
  add column if not exists require_roster_claim boolean not null default false;

-- 3. Teacher/Admin roster import audit table
create table if not exists public.roster_import_logs (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  academic_year_id uuid not null references public.academic_years(id) on delete cascade,
  imported_by_profile_id uuid references public.profiles(id) on delete set null,
  import_type text not null check (import_type in ('students', 'teachers')),
  total_rows integer not null default 0 check (total_rows >= 0),
  success_rows integer not null default 0 check (success_rows >= 0),
  failed_rows integer not null default 0 check (failed_rows >= 0),
  created_at timestamptz not null default now()
);

alter table public.roster_import_logs enable row level security;
revoke insert, update, delete on table public.roster_import_logs from public, anon, authenticated;
grant select on table public.roster_import_logs to authenticated;
grant all on table public.roster_import_logs to service_role;

drop policy if exists "roster_import_logs_admin_read" on public.roster_import_logs;
create policy "roster_import_logs_admin_read" on public.roster_import_logs
  for select using (
    school_id = current_profile_school_id()
    and current_profile_role() = 'admin'
  );
