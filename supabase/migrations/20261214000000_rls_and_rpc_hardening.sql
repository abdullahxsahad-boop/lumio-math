-- Migration: RLS Isolation & RPC Ownership Hardening
-- Safe additive migration:
-- 1. Fixes set_school_current_academic_year to verify Admin belongs to the target school.
-- 2. Enforces school-scoped, year-scoped, and role-scoped RLS on all core tables.

-- 1. Harden set_school_current_academic_year with explicit school ownership check
create or replace function public.set_school_current_academic_year(p_year_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_school_id uuid;
  v_status text;
  v_admin_school_id uuid;
begin
  if current_profile_role() <> 'admin' then
    raise exception 'ADMIN_PERMISSION_REQUIRED';
  end if;

  v_admin_school_id := current_profile_school_id();
  if v_admin_school_id is null then
    raise exception 'ADMIN_SCHOOL_NOT_FOUND';
  end if;

  select school_id, status into v_school_id, v_status
  from public.academic_years
  where id = p_year_id;

  if not found then
    raise exception 'ACADEMIC_YEAR_NOT_FOUND';
  end if;
  if v_school_id is distinct from v_admin_school_id then
    raise exception 'CROSS_SCHOOL_ACCESS_FORBIDDEN';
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

-- 2. School & Academic Year Scoped RLS Policies
-- Schools: members can read their own school; only own-school admin can update school name/settings
drop policy if exists "schools_same_school_read" on public.schools;
create policy "schools_same_school_read" on public.schools
  for select using (id = current_profile_school_id());

drop policy if exists "schools_admin_update" on public.schools;
create policy "schools_admin_update" on public.schools
  for update
  using (id = current_profile_school_id() and current_profile_role() = 'admin')
  with check (id = current_profile_school_id() and current_profile_role() = 'admin');

-- Academic Years: same school read; admin manage
drop policy if exists "academic_years_same_school_read" on public.academic_years;
create policy "academic_years_same_school_read" on public.academic_years
  for select using (school_id = current_profile_school_id());

drop policy if exists "academic_years_admin_write" on public.academic_years;
create policy "academic_years_admin_write" on public.academic_years
  for all
  using (school_id = current_profile_school_id() and current_profile_role() = 'admin')
  with check (school_id = current_profile_school_id() and current_profile_role() = 'admin');

-- Grades: admin write scoped to own school (read policy already scoped in 20261213000000)
drop policy if exists "grades_admin_write" on public.grades;
create policy "grades_admin_write" on public.grades
  for all
  using (school_id = current_profile_school_id() and current_profile_role() = 'admin')
  with check (school_id = current_profile_school_id() and current_profile_role() = 'admin');

-- Classrooms: same-school scoped read + admin write
drop policy if exists "classrooms_scoped_read" on public.classrooms;
create policy "classrooms_scoped_read" on public.classrooms
  for select using (
    school_id = current_profile_school_id()
    and (
      current_profile_role() = 'admin'
      or (
        current_profile_role() = 'teacher'
        and exists (
          select 1 from public.teacher_classrooms tc
          join public.teachers t on t.id = tc.teacher_id
          where t.profile_id = current_profile_id()
            and tc.classroom_id = classrooms.id
            and tc.academic_year_id = classrooms.academic_year_id
        )
      )
      or (
        current_profile_role() = 'student'
        and exists (
          select 1 from public.student_enrollments se
          join public.students s on s.id = se.student_id
          where s.profile_id = current_profile_id()
            and se.classroom_id = classrooms.id
            and se.academic_year_id = classrooms.academic_year_id
        )
      )
    )
  );

drop policy if exists "classrooms_admin_write" on public.classrooms;
create policy "classrooms_admin_write" on public.classrooms
  for all
  using (school_id = current_profile_school_id() and current_profile_role() = 'admin')
  with check (school_id = current_profile_school_id() and current_profile_role() = 'admin');

-- Teachers & Assignments: same school read; admin write
drop policy if exists "teachers_scoped_read" on public.teachers;
create policy "teachers_scoped_read" on public.teachers
  for select using (
    school_id = current_profile_school_id()
    and (current_profile_role() = 'admin' or profile_id = current_profile_id())
  );

drop policy if exists "teachers_admin_write" on public.teachers;
create policy "teachers_admin_write" on public.teachers
  for all
  using (school_id = current_profile_school_id() and current_profile_role() = 'admin')
  with check (school_id = current_profile_school_id() and current_profile_role() = 'admin');

drop policy if exists "teacher_grades_scoped_read" on public.teacher_grades;
create policy "teacher_grades_scoped_read" on public.teacher_grades
  for select using (
    exists (
      select 1 from public.teachers t
      where t.id = teacher_grades.teacher_id
        and t.school_id = current_profile_school_id()
        and (current_profile_role() = 'admin' or t.profile_id = current_profile_id())
    )
  );

drop policy if exists "teacher_grades_admin_write" on public.teacher_grades;
create policy "teacher_grades_admin_write" on public.teacher_grades
  for all
  using (
    current_profile_role() = 'admin'
    and exists (
      select 1 from public.teachers t
      where t.id = teacher_grades.teacher_id
        and t.school_id = current_profile_school_id()
    )
  )
  with check (
    current_profile_role() = 'admin'
    and exists (
      select 1 from public.teachers t
      where t.id = teacher_grades.teacher_id
        and t.school_id = current_profile_school_id()
    )
  );

drop policy if exists "teacher_classrooms_scoped_read" on public.teacher_classrooms;
create policy "teacher_classrooms_scoped_read" on public.teacher_classrooms
  for select using (
    exists (
      select 1 from public.teachers t
      where t.id = teacher_classrooms.teacher_id
        and t.school_id = current_profile_school_id()
        and (current_profile_role() = 'admin' or t.profile_id = current_profile_id())
    )
  );

drop policy if exists "teacher_classrooms_admin_write" on public.teacher_classrooms;
create policy "teacher_classrooms_admin_write" on public.teacher_classrooms
  for all
  using (
    current_profile_role() = 'admin'
    and exists (
      select 1 from public.teachers t
      where t.id = teacher_classrooms.teacher_id
        and t.school_id = current_profile_school_id()
    )
  )
  with check (
    current_profile_role() = 'admin'
    and exists (
      select 1 from public.teachers t
      where t.id = teacher_classrooms.teacher_id
        and t.school_id = current_profile_school_id()
    )
  );

-- Students & Enrollments: own record, assigned teacher (same classroom + year), or own-school admin
drop policy if exists "students_scoped_read" on public.students;
create policy "students_scoped_read" on public.students
  for select using (
    school_id = current_profile_school_id()
    and (
      current_profile_role() = 'admin'
      or profile_id = current_profile_id()
      or (
        current_profile_role() = 'teacher'
        and exists (
          select 1 from public.student_enrollments se
          join public.teacher_classrooms tc on tc.classroom_id = se.classroom_id
            and tc.academic_year_id = se.academic_year_id
          join public.teachers t on t.id = tc.teacher_id
          where se.student_id = students.id
            and t.profile_id = current_profile_id()
        )
      )
    )
  );

drop policy if exists "students_admin_write" on public.students;
create policy "students_admin_write" on public.students
  for all
  using (school_id = current_profile_school_id() and current_profile_role() = 'admin')
  with check (school_id = current_profile_school_id() and current_profile_role() = 'admin');

drop policy if exists "student_enrollments_admin_write" on public.student_enrollments;
create policy "student_enrollments_admin_write" on public.student_enrollments
  for all
  using (school_id = current_profile_school_id() and current_profile_role() = 'admin')
  with check (school_id = current_profile_school_id() and current_profile_role() = 'admin');

-- Lessons & Lesson Classrooms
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

drop policy if exists "lessons_staff_write" on public.lessons;
create policy "lessons_staff_write" on public.lessons
  for all
  using (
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
    )
  )
  with check (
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
    )
  );

drop policy if exists "lesson_classrooms_scoped" on public.lesson_classrooms;
create policy "lesson_classrooms_scoped" on public.lesson_classrooms
  for all
  using (
    exists (
      select 1 from public.lessons l
      where l.id = lesson_classrooms.lesson_id
        and l.school_id = current_profile_school_id()
    )
  )
  with check (
    current_profile_role() in ('admin', 'teacher')
    and exists (
      select 1 from public.lessons l
      where l.id = lesson_classrooms.lesson_id
        and l.school_id = current_profile_school_id()
    )
  );

-- Questions: Admin & assigned Teachers can manage; Students cannot read raw correct_answer/explanation directly if hidden (use get_student_quiz_review RPC)
drop policy if exists "questions_staff_all" on public.questions;
create policy "questions_staff_all" on public.questions
  for all
  using (
    current_profile_role() in ('admin', 'teacher')
    and exists (
      select 1 from public.lessons l
      where l.id = questions.lesson_id
        and l.school_id = current_profile_school_id()
        and (
          current_profile_role() = 'admin'
          or exists (
            select 1 from public.teacher_grades tg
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
      select 1 from public.lessons l
      where l.id = questions.lesson_id
        and l.school_id = current_profile_school_id()
    )
  );

-- Quiz Attempts, Student Answers & Scores
drop policy if exists "quiz_attempts_scoped" on public.quiz_attempts;
create policy "quiz_attempts_scoped" on public.quiz_attempts
  for all
  using (
    exists (
      select 1 from public.students s
      where s.id = quiz_attempts.student_id
        and s.school_id = current_profile_school_id()
        and (
          current_profile_role() = 'admin'
          or s.profile_id = current_profile_id()
          or (
            current_profile_role() = 'teacher'
            and exists (
              select 1 from public.student_enrollments se
              join public.teacher_classrooms tc on tc.classroom_id = se.classroom_id
                and tc.academic_year_id = se.academic_year_id
              join public.teachers t on t.id = tc.teacher_id
              where se.student_id = s.id
                and se.academic_year_id = quiz_attempts.academic_year_id
                and t.profile_id = current_profile_id()
            )
          )
        )
    )
  )
  with check (
    exists (
      select 1 from public.students s
      where s.id = quiz_attempts.student_id
        and s.school_id = current_profile_school_id()
        and s.profile_id = current_profile_id()
    )
  );

drop policy if exists "student_answers_scoped" on public.student_answers;
create policy "student_answers_scoped" on public.student_answers
  for select using (
    exists (
      select 1 from public.quiz_attempts qa
      join public.students s on s.id = qa.student_id
      where qa.id = student_answers.attempt_id
        and s.school_id = current_profile_school_id()
        and (current_profile_role() = 'admin' or s.profile_id = current_profile_id())
    )
  );

drop policy if exists "scores_scoped_read" on public.scores;
create policy "scores_scoped_read" on public.scores
  for select using (
    exists (
      select 1 from public.students s
      where s.id = scores.student_id
        and s.school_id = current_profile_school_id()
        and (
          current_profile_role() = 'admin'
          or s.profile_id = current_profile_id()
          or (
            current_profile_role() = 'teacher'
            and exists (
              select 1 from public.student_enrollments se
              join public.teacher_classrooms tc on tc.classroom_id = se.classroom_id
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
