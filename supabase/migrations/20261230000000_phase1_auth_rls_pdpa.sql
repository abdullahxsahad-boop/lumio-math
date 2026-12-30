-- Migration: Phase 1 — Auth Hardening, Teacher/Admin PIN Reset Approval,
-- Server-Enforced First-Login PIN Change, Session Revocation (pin_version),
-- Scoped RLS (PDPA), and Teacher Read Access to student_answers.
--
-- Strictly additive & idempotent: ZERO existing data is deleted.
-- Run AFTER 20261229000000_quiz_schedule_and_late_status.sql.

-- =====================================================================
-- 1. Student security columns & Profile PDPA columns
-- =====================================================================
alter table public.students
  add column if not exists must_change_pin boolean not null default false,
  add column if not exists temp_pin_expires_at timestamptz,
  add column if not exists pin_changed_at timestamptz,
  add column if not exists pin_version integer not null default 1;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'students_pin_version_positive_check'
  ) then
    alter table public.students
      add constraint students_pin_version_positive_check check (pin_version >= 1);
  end if;
end;
$$;

alter table public.profiles
  add column if not exists pdpa_consented_at timestamptz,
  add column if not exists pdpa_policy_version text;

-- Keep pin_hash completely hidden from authenticated clients, and keep security
-- columns READ-ONLY for authenticated clients (writes go via service_role only).
revoke select on table public.students from public, anon, authenticated;
grant select (
  id,
  profile_id,
  school_id,
  academic_year_id,
  grade_id,
  classroom_id,
  student_code,
  first_name,
  last_name,
  nickname,
  status,
  total_score,
  must_change_pin,
  temp_pin_expires_at,
  pin_changed_at,
  pin_version
) on table public.students to authenticated;
grant select on table public.students to service_role;

revoke update on table public.students from public, anon, authenticated;
grant update (
  id,
  profile_id,
  school_id,
  academic_year_id,
  grade_id,
  classroom_id,
  student_code,
  first_name,
  last_name,
  nickname,
  status,
  total_score
) on table public.students to authenticated;

-- =====================================================================
-- 2. Teacher/Admin-approved PIN reset requests & immutable audit logs
-- =====================================================================
create table if not exists public.pin_reset_requests (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  academic_year_id uuid not null references public.academic_years(id) on delete cascade,
  classroom_id uuid not null references public.classrooms(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'expired')),
  requested_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by_profile_id uuid references public.profiles(id) on delete set null,
  resolution_note text
);

create unique index if not exists idx_pin_reset_requests_one_pending_per_student
  on public.pin_reset_requests (student_id)
  where (status = 'pending');

create index if not exists idx_pin_reset_requests_school_status
  on public.pin_reset_requests (school_id, status, requested_at desc);

alter table public.pin_reset_requests enable row level security;
revoke insert, update, delete on table public.pin_reset_requests from public, anon, authenticated;
grant select on table public.pin_reset_requests to authenticated;
grant all on table public.pin_reset_requests to service_role;

drop policy if exists "pin_reset_requests_staff_read" on public.pin_reset_requests;
create policy "pin_reset_requests_staff_read" on public.pin_reset_requests
  for select using (
    school_id = current_profile_school_id()
    and (
      current_profile_role() = 'admin'
      or (
        current_profile_role() = 'teacher'
        and exists (
          select 1
          from public.teacher_classrooms tc
          join public.teachers t on t.id = tc.teacher_id
          where t.profile_id = current_profile_id()
            and tc.classroom_id = pin_reset_requests.classroom_id
            and tc.academic_year_id = pin_reset_requests.academic_year_id
        )
      )
    )
  );

create table if not exists public.pin_reset_audit_logs (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid references public.students(id) on delete set null,
  student_code_snapshot text not null default '',
  action text not null check (
    action in (
      'requested',
      'approved_temp_pin',
      'rejected',
      'admin_manual_reset',
      'student_changed_own_pin',
      'temp_pin_expired_login'
    )
  ),
  actor_profile_id uuid references public.profiles(id) on delete set null,
  actor_role text not null,
  temp_pin_expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_pin_reset_audit_logs_school_created
  on public.pin_reset_audit_logs (school_id, created_at desc);

alter table public.pin_reset_audit_logs enable row level security;
revoke insert, update, delete on table public.pin_reset_audit_logs from public, anon, authenticated;
grant select on table public.pin_reset_audit_logs to authenticated;
grant all on table public.pin_reset_audit_logs to service_role;

drop policy if exists "pin_reset_audit_logs_staff_read" on public.pin_reset_audit_logs;
create policy "pin_reset_audit_logs_staff_read" on public.pin_reset_audit_logs
  for select using (
    school_id = current_profile_school_id()
    and (
      current_profile_role() = 'admin'
      or (
        current_profile_role() = 'teacher'
        and exists (
          select 1
          from public.student_enrollments se
          join public.teacher_classrooms tc
            on tc.classroom_id = se.classroom_id
            and tc.academic_year_id = se.academic_year_id
          join public.teachers t on t.id = tc.teacher_id
          where se.student_id = pin_reset_audit_logs.student_id
            and t.profile_id = current_profile_id()
        )
      )
    )
  );

-- =====================================================================
-- 3. Server-side session validity & must_change_pin helpers
-- =====================================================================
create or replace function public.is_student_session_valid()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when current_profile_role() is distinct from 'student' then true
    else exists (
      select 1
      from public.students s
      where s.profile_id = current_profile_id()
        and s.status = 'active'
        and coalesce(
          nullif(auth.jwt()->'app_metadata'->>'lumio_pv', '')::integer,
          1
        ) = s.pin_version
    )
  end;
$$;

create or replace function public.student_must_change_pin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((
    select s.must_change_pin
    from public.students s
    where s.profile_id = current_profile_id()
      and current_profile_role() = 'student'
    limit 1
  ), false);
$$;

create or replace function public.student_can_access_learning()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when current_profile_role() is distinct from 'student' then true
    else public.is_student_session_valid() and not public.student_must_change_pin()
  end;
$$;

revoke all on function public.is_student_session_valid() from public, anon;
revoke all on function public.student_must_change_pin() from public, anon;
revoke all on function public.student_can_access_learning() from public, anon;
grant execute on function public.is_student_session_valid() to authenticated;
grant execute on function public.student_must_change_pin() to authenticated;
grant execute on function public.student_can_access_learning() to authenticated;

-- Safe RPC for client to inspect its own security status & PDPA consent
create or replace function public.get_my_student_security_status()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'profile_id', p.id,
    'role', p.role,
    'pdpa_consented_at', p.pdpa_consented_at,
    'pdpa_policy_version', p.pdpa_policy_version,
    'must_change_pin', coalesce(s.must_change_pin, false),
    'temp_pin_expires_at', s.temp_pin_expires_at,
    'pin_changed_at', s.pin_changed_at,
    'session_valid', public.is_student_session_valid(),
    'server_now', now()
  )
  from public.profiles p
  left join public.students s on s.profile_id = p.id
  where p.id = current_profile_id()
  limit 1;
$$;

revoke all on function public.get_my_student_security_status() from public, anon;
grant execute on function public.get_my_student_security_status() to authenticated;

-- Safe RPC to record PDPA notice acknowledgment for the signed-in user only
create or replace function public.accept_pdpa_notice(p_version text default '1.0')
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_profile_id uuid := current_profile_id();
  v_now timestamptz := now();
  v_version text := coalesce(nullif(btrim(p_version), ''), '1.0');
begin
  if v_profile_id is null then
    raise exception 'AUTHENTICATION_REQUIRED';
  end if;
  if length(v_version) > 32 then
    raise exception 'INVALID_POLICY_VERSION';
  end if;
  update public.profiles
  set pdpa_consented_at = v_now,
      pdpa_policy_version = v_version
  where id = v_profile_id;
  return jsonb_build_object('ok', true, 'pdpa_consented_at', v_now, 'pdpa_policy_version', v_version);
end;
$$;

revoke all on function public.accept_pdpa_notice(text) from public, anon;
grant execute on function public.accept_pdpa_notice(text) to authenticated;

-- =====================================================================
-- 4. Tighten PDPA & Cross-Role / Cross-School RLS Policies
-- =====================================================================

-- Profiles: students see ONLY themselves; teachers see self + assigned students;
-- admins see all profiles in their own school.
drop policy if exists "profiles_select_same_school" on public.profiles;
drop policy if exists "profiles_select_scoped" on public.profiles;
create policy "profiles_select_scoped" on public.profiles
  for select using (
    id = current_profile_id()
    or (
      school_id = current_profile_school_id()
      and (
        current_profile_role() = 'admin'
        or (
          current_profile_role() = 'teacher'
          and profiles.role = 'student'
          and exists (
            select 1
            from public.students s
            join public.student_enrollments se on se.student_id = s.id
            join public.teacher_classrooms tc
              on tc.classroom_id = se.classroom_id
              and tc.academic_year_id = se.academic_year_id
            join public.teachers t on t.id = tc.teacher_id
            where s.profile_id = profiles.id
              and t.profile_id = current_profile_id()
          )
        )
      )
    )
  );

-- Student Answers: allow assigned teachers to SELECT answers (needed for review & weak-topic analytics),
-- and enforce student_can_access_learning() for students.
drop policy if exists "student_answers_scoped" on public.student_answers;
create policy "student_answers_scoped" on public.student_answers
  for select using (
    exists (
      select 1
      from public.quiz_attempts qa
      join public.students s on s.id = qa.student_id
      where qa.id = student_answers.attempt_id
        and s.school_id = current_profile_school_id()
        and (
          current_profile_role() = 'admin'
          or (s.profile_id = current_profile_id() and public.student_can_access_learning())
          or (
            current_profile_role() = 'teacher'
            and exists (
              select 1
              from public.student_enrollments se
              join public.teacher_classrooms tc
                on tc.classroom_id = se.classroom_id
                and tc.academic_year_id = se.academic_year_id
              join public.teachers t on t.id = tc.teacher_id
              where se.student_id = s.id
                and se.academic_year_id = qa.academic_year_id
                and t.profile_id = current_profile_id()
            )
          )
        )
    )
  );

-- Lessons: students can read published lessons only when session is valid & PIN changed.
drop policy if exists "lessons_scoped_read" on public.lessons;
create policy "lessons_scoped_read" on public.lessons
  for select using (
    school_id = current_profile_school_id()
    and (
      current_profile_role() = 'admin'
      or (
        current_profile_role() = 'teacher'
        and exists (
          select 1 from public.teacher_grades tg
          join public.teachers t on t.id = tg.teacher_id
          where t.profile_id = current_profile_id()
            and tg.grade_id = lessons.grade_id
            and tg.academic_year_id = lessons.academic_year_id
        )
      )
      or (
        current_profile_role() = 'student'
        and public.student_can_access_learning()
        and lessons.status = 'published'
        and exists (
          select 1 from public.student_enrollments se
          join public.students s on s.id = se.student_id
          where s.profile_id = current_profile_id()
            and se.status = 'active'
            and se.academic_year_id = lessons.academic_year_id
            and se.grade_id = lessons.grade_id
            and (
              lessons.publish_all_in_grade = true
              or exists (
                select 1 from public.lesson_classrooms lc
                where lc.lesson_id = lessons.id
                  and lc.classroom_id = se.classroom_id
              )
            )
        )
      )
    )
  );

-- Quiz Attempts: enforce student_can_access_learning() for student reads.
drop policy if exists "quiz_attempts_scoped_select" on public.quiz_attempts;
create policy "quiz_attempts_scoped_select" on public.quiz_attempts
  for select using (
    exists (
      select 1
      from public.students s
      where s.id = quiz_attempts.student_id
        and s.school_id = current_profile_school_id()
        and (
          current_profile_role() = 'admin'
          or (s.profile_id = current_profile_id() and public.student_can_access_learning())
          or (
            current_profile_role() = 'teacher'
            and exists (
              select 1
              from public.student_enrollments se
              join public.teacher_classrooms tc
                on tc.classroom_id = se.classroom_id
                and tc.academic_year_id = se.academic_year_id
              join public.teachers t on t.id = tc.teacher_id
              where se.student_id = s.id
                and se.academic_year_id = quiz_attempts.academic_year_id
                and t.profile_id = current_profile_id()
            )
          )
        )
    )
  );

-- Scores: enforce student_can_access_learning() for student reads.
drop policy if exists "scores_scoped_read" on public.scores;
create policy "scores_scoped_read" on public.scores
  for select using (
    exists (
      select 1
      from public.students s
      where s.id = scores.student_id
        and s.school_id = current_profile_school_id()
        and (
          current_profile_role() = 'admin'
          or (s.profile_id = current_profile_id() and public.student_can_access_learning())
          or (
            current_profile_role() = 'teacher'
            and exists (
              select 1
              from public.student_enrollments se
              join public.teacher_classrooms tc
                on tc.classroom_id = se.classroom_id
                and tc.academic_year_id = se.academic_year_id
              join public.teachers t on t.id = tc.teacher_id
              where se.student_id = s.id
                and se.academic_year_id = scores.academic_year_id
                and t.profile_id = current_profile_id()
            )
          )
        )
    )
  );

-- =====================================================================
-- 5. Enforce session validity & must_change_pin inside Student RPCs
-- =====================================================================
create or replace function public.get_student_visible_lessons()
returns setof jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if current_profile_role() is distinct from 'student' then
    raise exception 'STUDENT_PERMISSION_REQUIRED';
  end if;
  if not public.is_student_session_valid() then
    raise exception 'SESSION_REVOKED';
  end if;
  if public.student_must_change_pin() then
    raise exception 'MUST_CHANGE_PIN';
  end if;

  return query
  select to_jsonb(l) || jsonb_build_object(
    'target_classroom_ids', coalesce((
      select jsonb_agg(lc.classroom_id order by lc.classroom_id)
      from public.lesson_classrooms lc where lc.lesson_id = l.id
    ), '[]'::jsonb),
    'server_now', now()
  )
  from public.lessons l
  join public.students s on s.profile_id = public.current_profile_id()
  join public.student_enrollments se on se.student_id = s.id
    and se.academic_year_id = l.academic_year_id
    and se.grade_id = l.grade_id
    and se.status = 'active'
  where s.status = 'active'
    and l.school_id = s.school_id
    and l.status = 'published'
    and (l.publish_all_in_grade or exists (
      select 1 from public.lesson_classrooms lc
      where lc.lesson_id = l.id and lc.classroom_id = se.classroom_id
    ));
end;
$$;

create or replace function public.get_student_visible_questions()
returns setof jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if current_profile_role() is distinct from 'student' then
    raise exception 'STUDENT_PERMISSION_REQUIRED';
  end if;
  if not public.is_student_session_valid() then
    raise exception 'SESSION_REVOKED';
  end if;
  if public.student_must_change_pin() then
    raise exception 'MUST_CHANGE_PIN';
  end if;

  return query
  select jsonb_build_object(
    'lesson_id', q.lesson_id,
    'id', q.id,
    'question_text', q.question_text,
    'question_type', q.question_type,
    'options', q.options,
    'tolerance', q.tolerance,
    'points', q.points,
    'order_index', q.order_index
  )
  from public.questions q
  join public.lessons l on l.id = q.lesson_id
  join public.students s on s.profile_id = public.current_profile_id()
  join public.student_enrollments se on se.student_id = s.id
    and se.academic_year_id = l.academic_year_id
    and se.grade_id = l.grade_id
    and se.status = 'active'
  where s.status = 'active'
    and l.school_id = s.school_id
    and l.status = 'published'
    and (l.publish_all_in_grade or exists (
      select 1 from public.lesson_classrooms lc
      where lc.lesson_id = l.id and lc.classroom_id = se.classroom_id
    ))
  order by q.lesson_id, q.order_index;
end;
$$;

create or replace function public.get_student_quiz_review(p_attempt_id uuid)
returns table (
  question_id uuid,
  question_text text,
  raw_answer text,
  is_correct boolean,
  earned_points integer,
  correct_answer text,
  explanation text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if current_profile_role() is distinct from 'student' then
    raise exception 'STUDENT_PERMISSION_REQUIRED';
  end if;
  if not public.is_student_session_valid() then
    raise exception 'SESSION_REVOKED';
  end if;
  if public.student_must_change_pin() then
    raise exception 'MUST_CHANGE_PIN';
  end if;

  return query
  select
    q.id as question_id,
    q.question_text,
    sa.raw_answer,
    sa.is_correct,
    sa.earned_points,
    case when l.explanation_policy in ('answer_only', 'answer_and_explanation') then q.correct_answer else null end as correct_answer,
    case when l.explanation_policy = 'answer_and_explanation' then q.explanation else null end as explanation
  from public.quiz_attempts qa
  join public.lessons l on l.id = qa.lesson_id
  join public.questions q on q.lesson_id = l.id
  left join public.student_answers sa on sa.attempt_id = qa.id and sa.question_id = q.id
  join public.students s on s.id = qa.student_id
  where qa.id = p_attempt_id
    and qa.status = 'submitted'
    and s.profile_id = current_profile_id()
    and s.status = 'active';
end;
$$;

-- Guarded submit wrapper enforces session revocation & must_change_pin on the server
create or replace function public.submit_student_quiz_attempt_guarded(
  p_attempt_id uuid,
  p_draft_answers jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_student_id uuid;
begin
  if current_profile_role() is distinct from 'student' then
    raise exception 'STUDENT_PERMISSION_REQUIRED';
  end if;
  if not public.is_student_session_valid() then
    raise exception 'SESSION_REVOKED';
  end if;
  if public.student_must_change_pin() then
    raise exception 'MUST_CHANGE_PIN';
  end if;

  select id
    into v_student_id
  from public.students
  where profile_id = current_profile_id()
    and status = 'active';

  if v_student_id is null then
    raise exception 'STUDENT_PERMISSION_REQUIRED';
  end if;

  return public.submit_student_quiz_attempt(p_attempt_id, p_draft_answers);
end;
$$;

create or replace function public.start_student_quiz_attempt_guarded(p_attempt_id uuid, p_lesson_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if current_profile_role() is distinct from 'student' then
    raise exception 'STUDENT_PERMISSION_REQUIRED';
  end if;
  if not public.is_student_session_valid() then
    raise exception 'SESSION_REVOKED';
  end if;
  if public.student_must_change_pin() then
    raise exception 'MUST_CHANGE_PIN';
  end if;
  return public.start_student_quiz_attempt(p_attempt_id, p_lesson_id);
end;
$$;

create or replace function public.save_student_quiz_draft_guarded(
  p_attempt_id uuid,
  p_lesson_id uuid,
  p_current_question_index integer,
  p_draft_answers jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if current_profile_role() is distinct from 'student' then
    raise exception 'STUDENT_PERMISSION_REQUIRED';
  end if;
  if not public.is_student_session_valid() then
    raise exception 'SESSION_REVOKED';
  end if;
  if public.student_must_change_pin() then
    raise exception 'MUST_CHANGE_PIN';
  end if;
  return public.save_student_quiz_draft(p_attempt_id, p_lesson_id, p_current_question_index, p_draft_answers);
end;
$$;

revoke all on function public.get_student_visible_lessons() from public, anon;
revoke all on function public.get_student_visible_questions() from public, anon;
revoke all on function public.get_student_quiz_review(uuid) from public, anon;
revoke all on function public.submit_student_quiz_attempt_guarded(uuid, jsonb) from public, anon;
revoke all on function public.start_student_quiz_attempt(uuid, uuid) from public, anon, authenticated;
revoke all on function public.save_student_quiz_draft(uuid, uuid, integer, jsonb) from public, anon, authenticated;
revoke all on function public.start_student_quiz_attempt_guarded(uuid, uuid) from public, anon;
revoke all on function public.save_student_quiz_draft_guarded(uuid, uuid, integer, jsonb) from public, anon;

grant execute on function public.get_student_visible_lessons() to authenticated;
grant execute on function public.get_student_visible_questions() to authenticated;
grant execute on function public.get_student_quiz_review(uuid) to authenticated;
grant execute on function public.submit_student_quiz_attempt_guarded(uuid, jsonb) to authenticated;
grant execute on function public.start_student_quiz_attempt_guarded(uuid, uuid) to authenticated;
grant execute on function public.save_student_quiz_draft_guarded(uuid, uuid, integer, jsonb) to authenticated;
grant execute on function public.start_student_quiz_attempt(uuid, uuid) to service_role;
grant execute on function public.save_student_quiz_draft(uuid, uuid, integer, jsonb) to service_role;
