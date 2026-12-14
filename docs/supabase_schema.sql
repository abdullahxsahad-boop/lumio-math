-- LUMIO Educational Learning App - Supabase PostgreSQL Schema & RLS
-- รองรับการแบ่งสิทธิ์บทเรียนตามระดับชั้น ห้องเรียน ปีการศึกษา และ Row Level Security (RLS)

create extension if not exists "pgcrypto";

-- 1. โรงเรียน (Schools)
create table if not exists schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text unique not null,
  created_at timestamptz default now()
);

-- 2. ปีการศึกษา (Academic Years)
create table if not exists academic_years (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  year_label text not null,
  is_active boolean not null default false,
  created_at timestamptz default now(),
  unique (school_id, year_label)
);

-- 3. โปรไฟล์ผู้ใช้และบทบาท (Profiles)
create table if not exists profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique,
  school_id uuid not null references schools(id) on delete cascade,
  role text not null check (role in ('student', 'teacher', 'admin')),
  full_name text not null,
  created_at timestamptz default now()
);

-- 4. ระดับชั้น (Grades)
create table if not exists grades (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  name text not null,                -- เช่น 'อ.1', 'ป.5', 'ม.1'
  category text not null check (category in ('kindergarten', 'primary', 'secondary')),
  order_index integer not null default 0,
  is_active boolean not null default true,
  unique (school_id, name)
);

-- 5. ห้องเรียน (Classrooms) - แยกเลขห้องออกจากระดับชั้นเพื่อให้จัดเรียงและค้นหาง่าย
create table if not exists classrooms (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  academic_year_id uuid not null references academic_years(id) on delete cascade,
  grade_id uuid not null references grades(id) on delete cascade,
  room_number integer not null,
  room_name text not null,           -- เช่น 'ป.5/1', 'ป.5/2'
  join_code text unique not null,
  is_active boolean not null default true,
  created_at timestamptz default now(),
  unique (school_id, academic_year_id, grade_id, room_number)
);

-- 6. นักเรียน (Students)
create table if not exists students (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references profiles(id) on delete cascade,
  school_id uuid not null references schools(id) on delete cascade,
  academic_year_id uuid not null references academic_years(id) on delete restrict,
  grade_id uuid not null references grades(id) on delete restrict,
  classroom_id uuid not null references classrooms(id) on delete restrict,
  student_code text not null,
  first_name text not null,
  last_name text not null,
  nickname text,
  status text not null default 'active' check (status in ('active', 'suspended', 'transferred')),
  pin_hash text not null,
  total_score integer not null default 0,
  created_at timestamptz default now(),
  unique (school_id, academic_year_id, student_code)
);

-- 7. ครู (Teachers)
create table if not exists teachers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique not null references profiles(id) on delete cascade,
  school_id uuid not null references schools(id) on delete cascade,
  full_name text not null,
  created_at timestamptz default now()
);

-- 8. ระดับชั้นที่ครูได้รับมอบหมาย (Teacher Grades)
create table if not exists teacher_grades (
  teacher_id uuid not null references teachers(id) on delete cascade,
  grade_id uuid not null references grades(id) on delete cascade,
  assigned_at timestamptz default now(),
  primary key (teacher_id, grade_id)
);

-- 9. ห้องเรียนที่ครูได้รับมอบหมาย (Teacher Classrooms)
create table if not exists teacher_classrooms (
  teacher_id uuid not null references teachers(id) on delete cascade,
  classroom_id uuid not null references classrooms(id) on delete cascade,
  assigned_at timestamptz default now(),
  primary key (teacher_id, classroom_id)
);

-- 10. บทเรียน (Lessons)
create table if not exists lessons (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  academic_year_id uuid not null references academic_years(id) on delete cascade,
  grade_id uuid not null references grades(id) on delete restrict,
  subject text not null default 'คณิตศาสตร์',
  chapter_number integer not null default 1,
  title text not null,
  description text not null,
  estimated_minutes integer not null default 10,
  content_blocks jsonb not null default '[]'::jsonb,
  publish_all_in_grade boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published', 'archived')),
  show_explanations boolean not null default true,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 11. ห้องเป้าหมายของบทเรียน (Lesson Classrooms)
create table if not exists lesson_classrooms (
  lesson_id uuid not null references lessons(id) on delete cascade,
  classroom_id uuid not null references classrooms(id) on delete cascade,
  primary key (lesson_id, classroom_id)
);

-- 12. คำถามและตัวเลือก (Questions)
create table if not exists questions (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references lessons(id) on delete cascade,
  question_text text not null,
  question_type text not null check (question_type in ('multiple_choice', 'numeric')),
  options jsonb,
  correct_answer text not null,
  numeric_tolerance numeric default 0,
  points integer not null default 10,
  explanation text,
  order_index integer not null default 0
);

-- 13. การทำแบบทดสอบแต่ละครั้ง (Quiz Attempts)
create table if not exists quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id) on delete cascade,
  lesson_id uuid not null references lessons(id) on delete cascade,
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted')),
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  score integer not null default 0,
  max_score integer not null default 0,
  percentage numeric(5,2) not null default 0,
  correct_count integer not null default 0,
  wrong_count integer not null default 0,
  unanswered_count integer not null default 0
);

-- 14. คำตอบรายข้อของนักเรียน (Student Answers)
create table if not exists student_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references quiz_attempts(id) on delete cascade,
  question_id uuid not null references questions(id) on delete cascade,
  raw_answer text not null default '',
  normalized_answer text not null default '',
  is_correct boolean not null default false,
  earned_points integer not null default 0,
  unique (attempt_id, question_id)
);

-- 15. สรุปคะแนนรายบทเรียน (Scores)
create table if not exists scores (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id) on delete cascade,
  lesson_id uuid not null references lessons(id) on delete cascade,
  best_score integer not null default 0,
  max_score integer not null default 0,
  attempts_count integer not null default 0,
  last_submitted_at timestamptz default now(),
  unique (student_id, lesson_id)
);

-- Indexes
create index if not exists idx_students_classroom_score on students (classroom_id, total_score desc);
create index if not exists idx_lessons_grade_year_status on lessons (school_id, academic_year_id, grade_id, status);
create index if not exists idx_lesson_classrooms_classroom on lesson_classrooms (classroom_id);
create index if not exists idx_quiz_attempts_student_lesson on quiz_attempts (student_id, lesson_id, status);

-- Database-level invariant: a lesson target must belong to the same school, grade,
-- and academic year as the lesson, and targeted-publish mode must remain consistent.
create or replace function validate_lesson_classroom_target()
returns trigger language plpgsql security definer as $$
declare
  lesson_row lessons%rowtype;
  classroom_row classrooms%rowtype;
begin
  select * into lesson_row from lessons where id = new.lesson_id;
  select * into classroom_row from classrooms where id = new.classroom_id;

  if not found or lesson_row.publish_all_in_grade then
    raise exception 'invalid lesson target';
  end;
  if lesson_row.school_id <> classroom_row.school_id
    or lesson_row.academic_year_id <> classroom_row.academic_year_id
    or lesson_row.grade_id <> classroom_row.grade_id
  then
    raise exception 'lesson and classroom must belong to the same school, year, and grade';
  end;
  return new;
end;
$$;

drop trigger if exists trg_validate_lesson_classroom_target on lesson_classrooms;
create trigger trg_validate_lesson_classroom_target
before insert or update on lesson_classrooms
for each row execute function validate_lesson_classroom_target();

-- ============================================================================
-- Row Level Security (RLS)
-- ============================================================================
alter table schools enable row level security;
alter table academic_years enable row level security;
alter table profiles enable row level security;
alter table grades enable row level security;
alter table classrooms enable row level security;
alter table students enable row level security;
alter table teachers enable row level security;
alter table teacher_grades enable row level security;
alter table teacher_classrooms enable row level security;
alter table lessons enable row level security;
alter table lesson_classrooms enable row level security;
alter table questions enable row level security;
alter table quiz_attempts enable row level security;
alter table student_answers enable row level security;
alter table scores enable row level security;

create or replace function current_profile_id()
returns uuid language sql stable security definer as $$
  select id from profiles where auth_user_id = auth.uid() limit 1;
$$;

create or replace function current_profile_role()
returns text language sql stable security definer as $$
  select role from profiles where auth_user_id = auth.uid() limit 1;
$$;

-- Lessons:
-- 1) Admin เห็นและจัดการได้ทุกบทเรียนในโรงเรียน
-- 2) Teacher อ่าน/สร้าง/แก้ไขได้เฉพาะบทเรียนในระดับชั้นที่ได้รับมอบหมาย (teacher_grades)
-- 3) Student อ่านได้เฉพาะบทเรียนที่ published และตรงกับโรงเรียน ปีการศึกษา ระดับชั้น และห้องเรียนของตน
create policy "lessons_select_scoped" on lessons
  for select using (
    current_profile_role() = 'admin'
    or (
      current_profile_role() = 'teacher'
      and grade_id in (
        select tg.grade_id
        from teacher_grades tg
        join teachers t on t.id = tg.teacher_id
        where t.profile_id = current_profile_id()
      )
    )
    or (
      current_profile_role() = 'student'
      and status = 'published'
      and exists (
        select 1 from students s
        where s.profile_id = current_profile_id()
          and s.status = 'active'
          and s.school_id = lessons.school_id
          and s.academic_year_id = lessons.academic_year_id
          and s.grade_id = lessons.grade_id
          and (
            lessons.publish_all_in_grade = true
            or exists (
              select 1 from lesson_classrooms lc
              where lc.lesson_id = lessons.id and lc.classroom_id = s.classroom_id
            )
          )
      )
    )
  );

create policy "lessons_insert_teacher_or_admin" on lessons
  for insert with check (
    (
      current_profile_role() = 'admin'
      and school_id = (select p.school_id from profiles p where p.id = current_profile_id())
    )
    or (
      current_profile_role() = 'teacher'
      and school_id = (select p.school_id from profiles p where p.id = current_profile_id())
      and grade_id in (
        select tg.grade_id
        from teacher_grades tg
        join teachers t on t.id = tg.teacher_id
        where t.profile_id = current_profile_id()
      )
    )
  );

-- Replace broad lesson insert/update behavior with explicit school-scoped checks in deployments.
drop policy if exists "lessons_delete_teacher_or_admin" on lessons;
create policy "lessons_delete_teacher_or_admin" on lessons
  for delete using (
    (
      current_profile_role() = 'admin'
      and school_id = (select p.school_id from profiles p where p.id = current_profile_id())
    )
    or (
      current_profile_role() = 'teacher'
      and school_id = (select p.school_id from profiles p where p.id = current_profile_id())
      and grade_id in (
        select tg.grade_id
        from teacher_grades tg
        join teachers t on t.id = tg.teacher_id
        where t.profile_id = current_profile_id()
      )
    )
  );

create policy "lessons_update_teacher_or_admin" on lessons
  for update using (
    current_profile_role() = 'admin'
    or (
      current_profile_role() = 'teacher'
      and grade_id in (
        select tg.grade_id
        from teacher_grades tg
        join teachers t on t.id = tg.teacher_id
        where t.profile_id = current_profile_id()
      )
    )
  )
  with check (
    current_profile_role() = 'admin'
    or (
      current_profile_role() = 'teacher'
      and grade_id in (
        select tg.grade_id
        from teacher_grades tg
        join teachers t on t.id = tg.teacher_id
        where t.profile_id = current_profile_id()
      )
    )
  );

-- Lesson Classrooms: ป้องกันไม่ให้ผูกห้องเป้าหมายข้ามระดับชั้นหรือนอกสิทธิ์ครู
create policy "lesson_classrooms_manage_scoped" on lesson_classrooms
  for all using (
    current_profile_role() = 'admin'
    or (
      current_profile_role() = 'teacher'
      and exists (
        select 1
        from lessons l
        join classrooms c on c.id = lesson_classrooms.classroom_id
        join teachers t on t.profile_id = current_profile_id()
        join teacher_grades tg on tg.teacher_id = t.id and tg.grade_id = l.grade_id
        join teacher_classrooms tc on tc.teacher_id = t.id and tc.classroom_id = c.id
        where l.id = lesson_classrooms.lesson_id
          and c.grade_id = l.grade_id
          and c.academic_year_id = l.academic_year_id
      )
    )
  );
