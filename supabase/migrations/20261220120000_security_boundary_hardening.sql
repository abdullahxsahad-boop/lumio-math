-- Tighten tenant boundaries, client write access, and lesson target integrity.

revoke select on table public.students from public, anon, authenticated;
revoke select (pin_hash) on table public.students from public, anon, authenticated;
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
  total_score
) on table public.students to authenticated;
grant select on table public.students to service_role;

do $$
begin
  if exists (
    select 1
    from public.lesson_classrooms lc
    join public.lessons l on l.id = lc.lesson_id
    join public.classrooms c on c.id = lc.classroom_id
    where l.publish_all_in_grade
      or c.school_id is distinct from l.school_id
      or c.academic_year_id is distinct from l.academic_year_id
      or c.grade_id is distinct from l.grade_id
  ) then
    raise exception 'INVALID_LESSON_CLASSROOM_LINKS_EXIST';
  end if;
end;
$$;

drop policy if exists "schools_admin_update" on public.schools;
create policy "schools_admin_update" on public.schools
  for update
  using (
    id = current_profile_school_id()
    and current_profile_role() = 'admin'
  )
  with check (
    id = current_profile_school_id()
    and current_profile_role() = 'admin'
    and (
      current_academic_year_id is null
      or exists (
        select 1
        from public.academic_years ay
        where ay.id = schools.current_academic_year_id
          and ay.school_id = schools.id
      )
    )
  );

drop policy if exists "student_enrollments_scoped" on public.student_enrollments;
create policy "student_enrollments_scoped" on public.student_enrollments
  for select using (
    school_id = current_profile_school_id()
    and (
      current_profile_role() = 'admin'
      or student_id = current_student_id()
      or (
        current_profile_role() = 'teacher'
        and exists (
          select 1
          from public.teacher_classrooms tc
          join public.teachers t on t.id = tc.teacher_id
          where t.profile_id = current_profile_id()
            and tc.classroom_id = student_enrollments.classroom_id
            and tc.academic_year_id = student_enrollments.academic_year_id
        )
      )
    )
  );

drop policy if exists "grades_scoped_read" on public.grades;
create policy "grades_scoped_read" on public.grades
  for select using (
    school_id = current_profile_school_id()
    and (
      current_profile_role() = 'admin'
      or (
        current_profile_role() = 'teacher'
        and exists (
          select 1
          from public.teacher_grades tg
          join public.teachers t on t.id = tg.teacher_id
          where t.profile_id = current_profile_id()
            and tg.grade_id = grades.id
            and tg.academic_year_id = grades.academic_year_id
        )
      )
      or (
        current_profile_role() = 'student'
        and exists (
          select 1
          from public.student_enrollments se
          join public.students s on s.id = se.student_id
          where s.profile_id = current_profile_id()
            and se.grade_id = grades.id
            and se.academic_year_id = grades.academic_year_id
        )
      )
    )
  );

create or replace function public.can_manage_lesson_classroom_link(
  p_lesson_id uuid,
  p_classroom_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.lessons l
    join public.classrooms c on c.id = p_classroom_id
    where l.id = p_lesson_id
      and l.school_id = current_profile_school_id()
      and c.school_id = l.school_id
      and c.academic_year_id = l.academic_year_id
      and c.grade_id = l.grade_id
      and not l.publish_all_in_grade
      and (
        current_profile_role() = 'admin'
        or (
          current_profile_role() = 'teacher'
          and exists (
            select 1
            from public.teacher_grades tg
            join public.teachers t on t.id = tg.teacher_id
            where t.profile_id = current_profile_id()
              and tg.grade_id = l.grade_id
              and tg.academic_year_id = l.academic_year_id
          )
          and exists (
            select 1
            from public.teacher_classrooms tc
            join public.teachers t on t.id = tc.teacher_id
            where t.profile_id = current_profile_id()
              and tc.classroom_id = c.id
              and tc.academic_year_id = c.academic_year_id
          )
        )
      )
  );
$$;

revoke all on function public.can_manage_lesson_classroom_link(uuid, uuid) from public, anon;
grant execute on function public.can_manage_lesson_classroom_link(uuid, uuid) to authenticated;

create or replace function public.validate_lesson_classroom_target()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_school_id uuid;
  v_academic_year_id uuid;
  v_grade_id uuid;
  v_publish_all boolean;
  v_classroom_school_id uuid;
  v_classroom_year_id uuid;
  v_classroom_grade_id uuid;
begin
  select school_id, academic_year_id, grade_id, publish_all_in_grade
    into v_school_id, v_academic_year_id, v_grade_id, v_publish_all
  from public.lessons
  where id = new.lesson_id;

  if not found then
    raise exception 'LESSON_NOT_FOUND';
  end if;

  select school_id, academic_year_id, grade_id
    into v_classroom_school_id, v_classroom_year_id, v_classroom_grade_id
  from public.classrooms
  where id = new.classroom_id;

  if not found
    or v_publish_all
    or v_school_id is distinct from v_classroom_school_id
    or v_academic_year_id is distinct from v_classroom_year_id
    or v_grade_id is distinct from v_classroom_grade_id
  then
    raise exception 'INVALID_LESSON_CLASSROOM_TARGET';
  end if;

  return new;
end;
$$;

revoke all on function public.validate_lesson_classroom_target() from public, anon, authenticated;
drop trigger if exists trg_validate_lesson_classroom_target on public.lesson_classrooms;
create trigger trg_validate_lesson_classroom_target
  before insert or update on public.lesson_classrooms
  for each row execute function public.validate_lesson_classroom_target();

create or replace function public.validate_lesson_target_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if exists (
    select 1
    from public.lesson_classrooms lc
    join public.classrooms c on c.id = lc.classroom_id
    where lc.lesson_id = new.id
      and (
        new.publish_all_in_grade
        or c.school_id is distinct from new.school_id
        or c.academic_year_id is distinct from new.academic_year_id
        or c.grade_id is distinct from new.grade_id
      )
  ) then
    raise exception 'LESSON_CLASSROOM_TARGET_MISMATCH';
  end if;

  return new;
end;
$$;

revoke all on function public.validate_lesson_target_change() from public, anon, authenticated;
drop trigger if exists trg_validate_lesson_target_change on public.lessons;
create trigger trg_validate_lesson_target_change
  before update of school_id, academic_year_id, grade_id, publish_all_in_grade
  on public.lessons
  for each row execute function public.validate_lesson_target_change();

drop policy if exists "lesson_classrooms_scoped" on public.lesson_classrooms;
create policy "lesson_classrooms_scoped" on public.lesson_classrooms
  for all
  using (public.can_manage_lesson_classroom_link(lesson_id, classroom_id))
  with check (public.can_manage_lesson_classroom_link(lesson_id, classroom_id));

drop policy if exists "questions_staff_all" on public.questions;
create policy "questions_staff_all" on public.questions
  for all
  using (
    current_profile_role() in ('admin', 'teacher')
    and exists (
      select 1
      from public.lessons l
      where l.id = questions.lesson_id
        and l.school_id = current_profile_school_id()
        and (
          current_profile_role() = 'admin'
          or exists (
            select 1
            from public.teacher_grades tg
            join public.teachers t on t.id = tg.teacher_id
            where t.profile_id = current_profile_id()
              and tg.grade_id = l.grade_id
              and tg.academic_year_id = l.academic_year_id
          )
        )
    )
  )
  with check (
    current_profile_role() in ('admin', 'teacher')
    and exists (
      select 1
      from public.lessons l
      where l.id = questions.lesson_id
        and l.school_id = current_profile_school_id()
        and (
          current_profile_role() = 'admin'
          or exists (
            select 1
            from public.teacher_grades tg
            join public.teachers t on t.id = tg.teacher_id
            where t.profile_id = current_profile_id()
              and tg.grade_id = l.grade_id
              and tg.academic_year_id = l.academic_year_id
          )
        )
    )
  );

drop policy if exists "quiz_attempts_scoped" on public.quiz_attempts;
create policy "quiz_attempts_scoped_select" on public.quiz_attempts
  for select using (
    exists (
      select 1
      from public.students s
      where s.id = quiz_attempts.student_id
        and s.school_id = current_profile_school_id()
        and (
          current_profile_role() = 'admin'
          or s.profile_id = current_profile_id()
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

revoke insert, update, delete on table public.quiz_attempts from public, anon, authenticated;
grant select, insert, update, delete on table public.quiz_attempts to service_role;

-- Defense in depth (mirrors quiz_attempts above): students/scores rows are only
-- ever written by SECURITY DEFINER RPCs or service_role Edge Functions, never by
-- direct client writes; RLS alone should not be the only barrier.
revoke insert, update, delete on table public.student_answers from public, anon, authenticated;
grant select, insert, update, delete on table public.student_answers to service_role;

revoke insert, update, delete on table public.scores from public, anon, authenticated;
grant select, insert, update, delete on table public.scores to service_role;

-- pin_hash must not be writable by clients either: replace the table-level UPDATE
-- grant with a column-level one over exactly the columns the app updates
-- (same list as the SELECT grant above; pin_hash deliberately excluded).
-- Registration/PIN rotation goes through student-pin-auth (service_role) only.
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

revoke all on function public.submit_student_quiz_attempt(uuid, jsonb) from public, anon, authenticated;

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

revoke all on function public.submit_student_quiz_attempt_guarded(uuid, jsonb) from public, anon;
grant execute on function public.submit_student_quiz_attempt_guarded(uuid, jsonb) to authenticated;
