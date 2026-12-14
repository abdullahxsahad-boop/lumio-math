-- Migration: School-level Current Academic Year for Authoritative Multi-Device Login Context
-- Safe additive migration: backfills schools.current_academic_year_id from academic_years.is_active.

alter table public.schools
  add column if not exists current_academic_year_id uuid references public.academic_years(id) on delete set null;

update public.schools s
set current_academic_year_id = (
  select ay.id
  from public.academic_years ay
  where ay.school_id = s.id and ay.is_active = true
  limit 1
)
where s.current_academic_year_id is null;

create unique index if not exists idx_academic_years_single_active_per_school
  on public.academic_years (school_id)
  where is_active = true;

-- Admin-only RPC to atomically switch the school's current academic year across all devices
create or replace function public.set_school_current_academic_year(p_year_id uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_school_id uuid;
  v_status text;
begin
  if current_profile_role() <> 'admin' then
    raise exception 'ADMIN_PERMISSION_REQUIRED';
  end if;

  select school_id, status into v_school_id, v_status
  from public.academic_years
  where id = p_year_id;

  if not found then
    raise exception 'ACADEMIC_YEAR_NOT_FOUND';
  end if;
  if v_status = 'archived' then
    raise exception 'CANNOT_ACTIVATE_ARCHIVED_YEAR';
  end if;

  update public.academic_years
  set is_active = (id = p_year_id)
  where school_id = v_school_id;

  update public.schools
  set current_academic_year_id = p_year_id
  where id = v_school_id;
end;
$$;
