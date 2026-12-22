-- Migration: Single Administrator Security & Anti-Role-Escalation for public.profiles
-- Strictly additive and idempotent: guards on to_regclass('public.profiles') so it is safe across environments.
-- Production Note: LocalStorage Demo enforces single-admin in client state; live Supabase relies on
-- Supabase Auth + these PostgreSQL constraints/triggers/RLS policies as the authoritative security boundary.

create or replace function public.current_profile_school_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select school_id
  from public.profiles
  where id = current_profile_id()
  limit 1;
$$;

create or replace function public.enforce_single_admin_profile_security()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_jwt_role text := coalesce(auth.role(), '');
  v_db_role text := coalesce(current_setting('role', true), '');
  v_is_privileged boolean := (v_jwt_role = 'service_role' or v_db_role in ('postgres', 'supabase_admin'));
begin
  -- Privileged backend / migration / service_role operations are permitted,
  -- subject to the table's unique partial index (max 1 admin per school).
  if v_is_privileged then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- Never allow creating an admin profile from client/public context
    if new.role = 'admin' then
      raise exception 'ADMIN_PUBLIC_REGISTRATION_FORBIDDEN';
    end if;
    -- Only an existing school admin (or service_role) can create teacher profiles
    if new.role = 'teacher' and current_profile_role() <> 'admin' then
      raise exception 'TEACHER_REGISTRATION_REQUIRES_ADMIN';
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.role is distinct from old.role then
      raise exception 'ROLE_ESCALATION_FORBIDDEN';
    end if;
    if new.school_id is distinct from old.school_id then
      raise exception 'SCHOOL_TRANSFER_FORBIDDEN';
    end if;
    -- Allow SET NULL (FK cascade when the auth user is deleted); forbid rebinding to another uid.
    if new.auth_user_id is distinct from old.auth_user_id and new.auth_user_id is not null then
      raise exception 'AUTH_USER_LINK_FORBIDDEN';
    end if;
    if old.role = 'admin' and current_profile_id() is distinct from old.id then
      raise exception 'ADMIN_PROFILE_MODIFICATION_FORBIDDEN';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.role = 'admin' then
      raise exception 'ADMIN_DELETION_FORBIDDEN';
    end if;
    return old;
  end if;

  return null;
end;
$$;

do $$
begin
  if to_regclass('public.profiles') is not null then
    -- 1. Enforce at most ONE administrator account per school at the database level
    create unique index if not exists idx_profiles_single_admin_per_school
      on public.profiles (school_id)
      where (role = 'admin');

    -- 2. Attach trigger to block public admin registration, role self-escalation, and admin deletion
    drop trigger if exists trg_enforce_single_admin_profile_security on public.profiles;
    create trigger trg_enforce_single_admin_profile_security
      before insert or update or delete on public.profiles
      for each row
      execute function public.enforce_single_admin_profile_security();

    -- 3. Ensure RLS is enabled on public.profiles with non-recursive school-scoped policies
    alter table public.profiles enable row level security;

    drop policy if exists "profiles_select_same_school" on public.profiles;
    create policy "profiles_select_same_school" on public.profiles
      for select
      using (
        id = current_profile_id()
        or school_id = current_profile_school_id()
      );

    -- Allow users (including the single admin) to update their own non-role fields;
    -- role changes and cross-school edits are blocked by trg_enforce_single_admin_profile_security.
    drop policy if exists "profiles_update_own_non_role" on public.profiles;
    create policy "profiles_update_own_non_role" on public.profiles
      for update
      using (id = current_profile_id())
      with check (id = current_profile_id());

    -- Student self-registration only; teacher/admin inserts are blocked for non-admins
    drop policy if exists "profiles_insert_student_only" on public.profiles;
    create policy "profiles_insert_student_only" on public.profiles
      for insert
      with check (
        (id = current_profile_id() and role = 'student')
        or (current_profile_role() = 'admin' and role = 'teacher' and school_id = current_profile_school_id())
      );
  end if;
end;
$$;
