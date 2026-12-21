-- Align assignment uniqueness with the academic-year dimension introduced earlier.
alter table public.teacher_grades drop constraint if exists teacher_grades_pkey;
alter table public.teacher_grades
  add constraint teacher_grades_pkey primary key (teacher_id, grade_id, academic_year_id);

alter table public.teacher_classrooms drop constraint if exists teacher_classrooms_pkey;
alter table public.teacher_classrooms
  add constraint teacher_classrooms_pkey primary key (teacher_id, classroom_id, academic_year_id);
