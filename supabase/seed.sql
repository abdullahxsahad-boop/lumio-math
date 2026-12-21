-- LUMIO staging bootstrap seed (idempotent).
-- Run AFTER all migrations, e.g. `npx supabase db push` (seed applies on `supabase db reset`
-- locally) or paste into the Supabase Dashboard SQL Editor for staging.
-- Creates: one school (code = VITE_SUPABASE_SCHOOL_CODE), academic year 2569, grades อ.1-ม.6, 1 classroom/level.
-- The single Admin account is created separately — see docs/phase-8.3-supabase-setup.md.

insert into public.schools (id, name, code)
values ('a0000000-0000-4000-8000-000000000001', 'โรงเรียนสาธิตนวัตกรรมการเรียนรู้', 'SCH-001')
on conflict (code) do nothing;

insert into public.academic_years (id, school_id, year_label, is_active, status)
values ('a0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', '2569', true, 'active')
on conflict (school_id, year_label) do nothing;

update public.schools
set current_academic_year_id = 'a0000000-0000-4000-8000-000000000002'
where id = 'a0000000-0000-4000-8000-000000000001'
  and current_academic_year_id is null;

insert into public.grades (id, school_id, academic_year_id, name, category, order_index, is_active)
values
  ('a0000000-0000-4000-8000-000000000101', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'อ.1', 'kindergarten', 1, true),
  ('a0000000-0000-4000-8000-000000000102', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'อ.2', 'kindergarten', 2, true),
  ('a0000000-0000-4000-8000-000000000103', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'อ.3', 'kindergarten', 3, true),
  ('a0000000-0000-4000-8000-000000000104', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'ป.1', 'primary', 4, true),
  ('a0000000-0000-4000-8000-000000000105', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'ป.2', 'primary', 5, true),
  ('a0000000-0000-4000-8000-000000000106', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'ป.3', 'primary', 6, true),
  ('a0000000-0000-4000-8000-000000000107', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'ป.4', 'primary', 7, true),
  ('a0000000-0000-4000-8000-000000000108', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'ป.5', 'primary', 8, true),
  ('a0000000-0000-4000-8000-000000000109', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'ป.6', 'primary', 9, true),
  ('a0000000-0000-4000-8000-000000000110', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'ม.1', 'secondary', 10, true),
  ('a0000000-0000-4000-8000-000000000111', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'ม.2', 'secondary', 11, true),
  ('a0000000-0000-4000-8000-000000000112', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'ม.3', 'secondary', 12, true),
  ('a0000000-0000-4000-8000-000000000113', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'ม.4', 'secondary', 13, true),
  ('a0000000-0000-4000-8000-000000000114', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'ม.5', 'secondary', 14, true),
  ('a0000000-0000-4000-8000-000000000115', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'ม.6', 'secondary', 15, true)
on conflict (school_id, academic_year_id, name) do nothing;

insert into public.classrooms (id, school_id, academic_year_id, grade_id, room_number, room_name, join_code, is_active)
select
  'a0000000-0000-4000-8000-0000000002' || lpad(to_char(g.order_index, 'FM00'), 2, '0'),
  g.school_id, g.academic_year_id, g.id, 1,
  g.name || '/1',
  'SIM-' || replace(replace(replace(g.name, 'อ.', 'K'), 'ป.', 'P'), 'ม.', 'M') || 'A',
  true
from public.grades g
where g.school_id = 'a0000000-0000-4000-8000-000000000001'
  and g.academic_year_id = 'a0000000-0000-4000-8000-000000000002'
on conflict (school_id, academic_year_id, grade_id, room_number) do nothing;
