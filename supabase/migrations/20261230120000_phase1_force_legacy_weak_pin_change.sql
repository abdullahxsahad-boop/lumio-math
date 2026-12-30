-- Migration: Phase 1 Follow-up — Force PIN Change for Legacy Hash '1234' Accounts
--            & Widen Audit Log Actions for Weak-PIN Detection
--
-- IMPORTANT DEPLOYMENT ORDER:
--   Run this migration ONLY AFTER:
--     1. Running 20261230000000_phase1_auth_rls_pdpa.sql
--     2. Deploying Edge Functions: student-pin-auth, staff-admin
--     3. Deploying the updated web frontend (contains ForcePinChangeGate & weak-PIN checks)
--
-- Why run AFTER deploy?
--   This migration sets must_change_pin = true and increments pin_version for legacy '1234'
--   accounts. Running it before the new frontend/Edge Functions are live would block those
--   students from learning without showing the PIN-change screen.
--
-- Strictly additive & idempotent: ZERO user accounts or learning records are deleted.
-- Does NOT affect pbkdf2$ accounts with strong user-chosen PINs.
-- (Salted pbkdf2$ accounts still using '1234' are automatically flagged at login time
--  by the updated student-pin-auth Edge Function, which also increments pin_version to
--  revoke any other open tabs/devices.)

-- =====================================================================
-- 1. Widen pin_reset_audit_logs.action check constraint (non-destructive)
-- =====================================================================
alter table public.pin_reset_audit_logs
  drop constraint if exists pin_reset_audit_logs_action_check;

alter table public.pin_reset_audit_logs
  add constraint pin_reset_audit_logs_action_check check (
    action in (
      'requested',
      'approved_temp_pin',
      'rejected',
      'admin_manual_reset',
      'student_changed_own_pin',
      'temp_pin_expired_login',
      'weak_pin_login_flagged',
      'legacy_1234_flagged'
    )
  );

-- =====================================================================
-- 2. Preview & flag ONLY legacy deterministic hash of '1234' (h_640068304c88c912)
--    Formula: lumio_salt_v1:1234 -> h_640068304c88c912
--    temp_pin_expires_at is left NULL so students are NOT permanently locked out:
--    they can sign in once with '1234' and must immediately set a strong new PIN.
--    pin_version is incremented so any already-open JWT session is revoked immediately.
-- =====================================================================
do $$
declare
  v_legacy_count integer := 0;
  v_pbkdf2_count integer := 0;
  v_flagged_count integer := 0;
begin
  select count(*) into v_legacy_count
  from public.students
  where pin_hash = 'h_640068304c88c912';

  select count(*) into v_pbkdf2_count
  from public.students
  where pin_hash like 'pbkdf2$%';

  raise notice 'Legacy hash 1234 accounts found: % (pbkdf2 accounts checked at login: %)', v_legacy_count, v_pbkdf2_count;

  with updated as (
    update public.students
    set must_change_pin = true,
        temp_pin_expires_at = null,
        pin_version = pin_version + 1
    where pin_hash = 'h_640068304c88c912'
      and must_change_pin = false
    returning id, school_id, student_code
  )
  insert into public.pin_reset_audit_logs (
    school_id,
    student_id,
    student_code_snapshot,
    action,
    actor_role
  )
  select
    u.school_id,
    u.id,
    u.student_code,
    'legacy_1234_flagged',
    'system'
  from updated u;

  get diagnostics v_flagged_count = row_count;
  raise notice 'Flagged % legacy 1234 student account(s) for mandatory PIN change & revoked old sessions.', v_flagged_count;
end;
$$;
