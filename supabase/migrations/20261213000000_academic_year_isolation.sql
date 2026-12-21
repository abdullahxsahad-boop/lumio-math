-- Migration: Academic Year Data Isolation across Grades, Enrollments, Teacher Assignments, Scores, and RLS
-- Safe additive migration: backfills existing rows using their parent relations without guessing or deleting data.

-- 1. Academic Years: support status ('active' | 'archived')
alter table public.academic_years
  add column if not exists status text not null default 'active'
    check (status in ('active', 'archived'));

-- 2. Grades: add academic_year_id (each academic year manages its own grades)
alter table public.grades
  add column if not exists academic_year_id uuid references public.academic_years(id) on delete restrict;

-- Backfill grades.academic_year_id from classrooms or active academic year of the same school
update public.grades g
set academic_year_id = coalesce(
  (select c.academic_year_id from public.classrooms c where c.grade_id = g.id limit 1),
  (select ay.id from public.academic_years ay where ay.school_id = g.school_id and ay.is_active = true limit 1)
)
where g.academic_year_id is null;

-- Fail loudly (rather than silently leaving NULL) if a grade has no derivable year;
-- run a manual backfill for the reported rows before re-running this migration.
do $$
begin
  if exists (select 1 from public.grades where academic_year_id is null) then
    raise exception 'GRADES_ACADEMIC_YEAR_BACKFILL_INCOMPLETE';
  end if;
end $$;

alter table public.grades
  alter column academic_year_id set not null;

alter table public.grades
  drop constraint if exists grades_school_id_name_key;

create unique index if not exists idx_grades_school_year_name
  on public.grades (school_id, academic_year_id, name);

-- 3. Student Enrollments (separate Student Identity from yearly Classroom Enrollment)
create table if not exists public.student_enrollments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  grade_id uuid not null references public.grades(id) on delete restrict,
  classroom_id uuid not null references public.classrooms(id) on delete restrict,
  status text not null default 'active' check (status in ('active', 'suspended', 'transferred')),
  enrolled_at timestamptz not null default now(),
  unique (student_id, academic_year_id)
);

-- Backfill student_enrollments from existing students
insert into public.student_enrollments (student_id, school_id, academic_year_id, grade_id, classroom_id, status)
select s.id, s.school_id, s.academic_year_id, s.grade_id, s.classroom_id, s.status
from public.students s
on conflict (student_id, academic_year_id) do nothing;

create index if not exists idx_student_enrollments_year_room
  on public.student_enrollments (school_id, academic_year_id, classroom_id);

-- 4. Teacher Assignments scoped by academic_year_id
alter table public.teacher_grades
  add column if not exists academic_year_id uuid references public.academic_years(id) on delete cascade;

update public.teacher_grades tg
set academic_year_id = g.academic_year_id
from public.grades g
where g.id = tg.grade_id and tg.academic_year_id is null;

do $$
begin
  if exists (select 1 from public.teacher_grades where academic_year_id is null) then
    raise exception 'TEACHER_GRADES_ACADEMIC_YEAR_BACKFILL_INCOMPLETE';
  end if;
end $$;

alter table public.teacher_grades
  alter column academic_year_id set not null;

alter table public.teacher_classrooms
  add column if not exists academic_year_id uuid references public.academic_years(id) on delete cascade;

update public.teacher_classrooms tc
set academic_year_id = c.academic_year_id
from public.classrooms c
where c.id = tc.classroom_id and tc.academic_year_id is null;

do $$
begin
  if exists (select 1 from public.teacher_classrooms where academic_year_id is null) then
    raise exception 'TEACHER_CLASSROOMS_ACADEMIC_YEAR_BACKFILL_INCOMPLETE';
  end if;
end $$;

alter table public.teacher_classrooms
  alter column academic_year_id set not null;

-- 5. Quiz Attempts & Scores: add academic_year_id derived from lesson
alter table public.quiz_attempts
  add column if not exists academic_year_id uuid references public.academic_years(id) on delete restrict;

update public.quiz_attempts qa
set academic_year_id = l.academic_year_id
from public.lessons l
where l.id = qa.lesson_id and qa.academic_year_id is null;

do $$
begin
  if exists (select 1 from public.quiz_attempts where academic_year_id is null) then
    raise exception 'QUIZ_ATTEMPTS_ACADEMIC_YEAR_BACKFILL_INCOMPLETE';
  end if;
end $$;

alter table public.quiz_attempts
  alter column academic_year_id set not null;

alter table public.scores
  add column if not exists academic_year_id uuid references public.academic_years(id) on delete restrict;

update public.scores sc
set academic_year_id = l.academic_year_id
from public.lessons l
where l.id = sc.lesson_id and sc.academic_year_id is null;

do $$
begin
  if exists (select 1 from public.scores where academic_year_id is null) then
    raise exception 'SCORES_ACADEMIC_YEAR_BACKFILL_INCOMPLETE';
  end if;
end $$;

alter table public.scores
  alter column academic_year_id set not null;

create index if not exists idx_quiz_attempts_year on public.quiz_attempts (academic_year_id, student_id);
create index if not exists idx_scores_year on public.scores (academic_year_id, student_id);

-- 6. RLS Policies enforcing Academic Year Isolation
-- SECURITY DEFINER helper (mirrors current_profile_id()): resolves the caller's
-- student row WITHOUT going through the students RLS policy. Policies below must
-- use this instead of subquerying public.students, otherwise
-- students -> student_enrollments -> students policies recurse infinitely
-- ("infinite recursion detected in policy for relation students").
create or replace function public.current_student_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select id
  from public.students
  where profile_id = current_profile_id()
  limit 1;
$$;

alter table public.student_enrollments enable row level security;

drop policy if exists "student_enrollments_scoped" on public.student_enrollments;
create policy "student_enrollments_scoped" on public.student_enrollments
  for select using (
    current_profile_role() = 'admin'
    or student_id = current_student_id()
    or (
      current_profile_role() = 'teacher'
      and exists (
        select 1 from public.teacher_classrooms tc
        join public.teachers t on t.id = tc.teacher_id
        where t.profile_id = current_profile_id()
          and tc.classroom_id = student_enrollments.classroom_id
          and tc.academic_year_id = student_enrollments.academic_year_id
      )
    )
  );

drop policy if exists "grades_scoped_read" on public.grades;
create policy "grades_scoped_read" on public.grades
  for select using (
    current_profile_role() = 'admin'
    or (
      current_profile_role() = 'teacher'
      and exists (
        select 1 from public.teacher_grades tg
        join public.teachers t on t.id = tg.teacher_id
        where t.profile_id = current_profile_id()
          and tg.grade_id = grades.id
          and tg.academic_year_id = grades.academic_year_id
      )
    )
    or (
      current_profile_role() = 'student'
      and exists (
        select 1 from public.student_enrollments se
        join public.students s on s.id = se.student_id
        where s.profile_id = current_profile_id()
          and se.grade_id = grades.id
          and se.academic_year_id = grades.academic_year_id
      )
    )
  );
