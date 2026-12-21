-- Migration: Base Schema Foundation for LUMIO Educational Platform
-- Strictly additive and idempotent: safe to run on an empty PostgreSQL/Supabase database
-- before 20261212000000_backup_restore_control_plane.sql and subsequent migrations.

create extension if not exists pgcrypto;

-- 1. Core Tenant & Academic Structure Tables
create table if not exists public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.academic_years (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  year_label text not null,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  unique (school_id, year_label)
);

create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  school_id uuid not null references public.schools(id) on delete restrict,
  role text not null check (role in ('student', 'teacher', 'admin')),
  full_name text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_profiles_school_role on public.profiles (school_id, role);
create index if not exists idx_profiles_auth_user on public.profiles (auth_user_id);

-- Auth helper functions (SECURITY DEFINER with locked search_path)
create or replace function public.current_profile_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select id
  from public.profiles
  where auth_user_id = auth.uid()
  limit 1;
$$;

create or replace function public.current_profile_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select role
  from public.profiles
  where auth_user_id = auth.uid()
  limit 1;
$$;

create table if not exists public.grades (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null,
  category text not null check (category in ('kindergarten', 'primary', 'secondary')),
  order_index integer not null default 1,
  is_active boolean not null default true,
  constraint grades_school_id_name_key unique (school_id, name)
);

create table if not exists public.classrooms (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  grade_id uuid not null references public.grades(id) on delete restrict,
  room_number integer not null check (room_number > 0),
  room_name text not null,
  join_code text not null,
  is_active boolean not null default true,
  unique (school_id, academic_year_id, grade_id, room_number),
  unique (school_id, academic_year_id, join_code)
);

create index if not exists idx_classrooms_school_year_grade
  on public.classrooms (school_id, academic_year_id, grade_id);

-- 2. People & Assignment Tables
create table if not exists public.teachers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  full_name text not null
);

create index if not exists idx_teachers_school on public.teachers (school_id);

create table if not exists public.teacher_grades (
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  grade_id uuid not null references public.grades(id) on delete cascade,
  primary key (teacher_id, grade_id)
);

create table if not exists public.teacher_classrooms (
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  classroom_id uuid not null references public.classrooms(id) on delete cascade,
  primary key (teacher_id, classroom_id)
);

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  grade_id uuid not null references public.grades(id) on delete restrict,
  classroom_id uuid not null references public.classrooms(id) on delete restrict,
  student_code text not null,
  first_name text not null,
  last_name text not null,
  nickname text,
  status text not null default 'active' check (status in ('active', 'suspended', 'transferred')),
  pin_hash text not null,
  total_score integer not null default 0 check (total_score >= 0),
  unique (school_id, student_code)
);

create index if not exists idx_students_school_classroom
  on public.students (school_id, academic_year_id, classroom_id);

-- 3. Learning & Assessment Tables
create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  grade_id uuid not null references public.grades(id) on delete restrict,
  grade_label text not null default '',
  subject text not null default 'คณิตศาสตร์',
  chapter_number integer not null default 1 check (chapter_number > 0),
  title text not null,
  description text not null default '',
  estimated_minutes integer not null default 15 check (estimated_minutes > 0),
  content_blocks jsonb not null default '[]'::jsonb,
  publish_all_in_grade boolean not null default true,
  created_by_profile_id uuid references public.profiles(id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  show_explanations boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_lessons_school_year_grade_status
  on public.lessons (school_id, academic_year_id, grade_id, status);

create table if not exists public.lesson_classrooms (
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  classroom_id uuid not null references public.classrooms(id) on delete cascade,
  primary key (lesson_id, classroom_id)
);

create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  question_text text not null,
  question_type text not null check (question_type in ('multiple_choice', 'numeric')),
  options jsonb,
  correct_answer text not null,
  tolerance double precision check (tolerance is null or tolerance >= 0),
  points integer not null default 10 check (points > 0),
  explanation text not null default '',
  order_index integer not null default 1
);

create index if not exists idx_questions_lesson_order
  on public.questions (lesson_id, order_index);

create table if not exists public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted')),
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  current_question_index integer not null default 0,
  draft_answers jsonb not null default '{}'::jsonb,
  score integer not null default 0 check (score >= 0),
  max_score integer not null default 0 check (max_score >= 0),
  percentage integer not null default 0 check (percentage >= 0 and percentage <= 100),
  correct_count integer not null default 0 check (correct_count >= 0),
  wrong_count integer not null default 0 check (wrong_count >= 0),
  unanswered_count integer not null default 0 check (unanswered_count >= 0)
);

create index if not exists idx_quiz_attempts_student_lesson
  on public.quiz_attempts (student_id, lesson_id);

create table if not exists public.student_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.quiz_attempts(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  raw_answer text not null default '',
  normalized_answer text not null default '',
  is_correct boolean not null default false,
  earned_points integer not null default 0 check (earned_points >= 0),
  unique (attempt_id, question_id)
);

create table if not exists public.scores (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  best_score integer not null default 0 check (best_score >= 0),
  max_score integer not null default 0 check (max_score >= 0),
  attempts_count integer not null default 0 check (attempts_count >= 0),
  last_submitted_at timestamptz not null default now(),
  unique (student_id, lesson_id)
);

-- Enable Row Level Security across all core tables (policies hardened in later migrations)
alter table public.schools enable row level security;
alter table public.academic_years enable row level security;
alter table public.profiles enable row level security;
alter table public.grades enable row level security;
alter table public.classrooms enable row level security;
alter table public.teachers enable row level security;
alter table public.teacher_grades enable row level security;
alter table public.teacher_classrooms enable row level security;
alter table public.students enable row level security;
alter table public.lessons enable row level security;
alter table public.lesson_classrooms enable row level security;
alter table public.questions enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.student_answers enable row level security;
alter table public.scores enable row level security;
