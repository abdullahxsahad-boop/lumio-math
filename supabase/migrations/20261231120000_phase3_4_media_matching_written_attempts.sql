-- Migration: Phases 3 & 4 — Private Media Storage (lumio-media),
-- Matching & Written Question Types, max_attempts Enforcement,
-- Server-Side Grading Updates & Teacher Written Grading RPC.
--
-- Strictly additive & idempotent: ZERO existing data is deleted.
-- Run AFTER 20261231000000_phase2_claim_codes_and_roster.sql.

-- =====================================================================
-- 1. Lessons: optional max_attempts limit
-- =====================================================================
alter table public.lessons
  add column if not exists max_attempts integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'lessons_max_attempts_check'
  ) then
    alter table public.lessons
      add constraint lessons_max_attempts_check
      check (max_attempts is null or (max_attempts >= 1 and max_attempts <= 50));
  end if;
end;
$$;

-- =====================================================================
-- 2. Questions: support matching & written types + image attachments
-- =====================================================================
alter table public.questions
  add column if not exists image_path text,
  add column if not exists matching_pairs jsonb,
  add column if not exists rubric_hint text;

alter table public.questions
  drop constraint if exists questions_question_type_check;

alter table public.questions
  add constraint questions_question_type_check
  check (question_type in ('multiple_choice', 'numeric', 'matching', 'written'));

-- =====================================================================
-- 3. Student Answers & Quiz Attempts: teacher review workflow
-- =====================================================================
alter table public.student_answers
  add column if not exists grading_status text not null default 'auto_graded',
  add column if not exists teacher_feedback text,
  add column if not exists graded_at timestamptz,
  add column if not exists graded_by_profile_id uuid references public.profiles(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'student_answers_grading_status_check'
  ) then
    alter table public.student_answers
      add constraint student_answers_grading_status_check
      check (grading_status in ('auto_graded', 'pending_review', 'teacher_graded'));
  end if;
end;
$$;

alter table public.quiz_attempts
  add column if not exists pending_review_count integer not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'quiz_attempts_pending_review_non_negative'
  ) then
    alter table public.quiz_attempts
      add constraint quiz_attempts_pending_review_non_negative check (pending_review_count >= 0);
  end if;
end;
$$;

-- =====================================================================
-- 4. Private Storage bucket 'lumio-media' (school-scoped paths: <school_id>/<lesson_id>/<file>)
-- =====================================================================
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'lumio-media',
      'lumio-media',
      false,
      2097152,
      array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
    )
    on conflict (id) do update set
      public = false,
      file_size_limit = 2097152,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  end if;
end;
$$;

do $$
begin
  if to_regclass('storage.objects') is not null then
    drop policy if exists "lumio_media_school_read" on storage.objects;
    create policy "lumio_media_school_read" on storage.objects
      for select using (
        bucket_id = 'lumio-media'
        and split_part(name, '/', 1) = current_profile_school_id()::text
        and (
          current_profile_role() in ('admin', 'teacher')
          or (current_profile_role() = 'student' and public.student_can_access_learning())
        )
      );

    drop policy if exists "lumio_media_staff_insert" on storage.objects;
    create policy "lumio_media_staff_insert" on storage.objects
      for insert with check (
        bucket_id = 'lumio-media'
        and split_part(name, '/', 1) = current_profile_school_id()::text
        and current_profile_role() in ('admin', 'teacher')
      );

    drop policy if exists "lumio_media_staff_delete" on storage.objects;
    create policy "lumio_media_staff_delete" on storage.objects
      for delete using (
        bucket_id = 'lumio-media'
        and split_part(name, '/', 1) = current_profile_school_id()::text
        and current_profile_role() in ('admin', 'teacher')
      );
  end if;
end;
$$;

-- =====================================================================
-- 5. Safe Student Question RPC (never exposes correct_answer or matching mapping!)
-- =====================================================================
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
    'options', case
      when q.question_type = 'matching' then coalesce((
        select jsonb_agg(pair->>'right' order by md5(q.id::text || ':' || (pair->>'right')))
        from jsonb_array_elements(coalesce(q.matching_pairs, '[]'::jsonb)) as pair
      ), q.options)
      else q.options
    end,
    'matching_left_items', case
      when q.question_type = 'matching' then coalesce((
        select jsonb_agg(pair->>'left')
        from jsonb_array_elements(coalesce(q.matching_pairs, '[]'::jsonb)) as pair
      ), '[]'::jsonb)
      else null
    end,
    'image_path', q.image_path,
    'rubric_hint', q.rubric_hint,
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

-- =====================================================================
-- 6. Upgrade Quiz Review RPC to include grading_status & teacher_feedback
-- =====================================================================
drop function if exists public.get_student_quiz_review(uuid);
create or replace function public.get_student_quiz_review(p_attempt_id uuid)
returns table (
  question_id uuid,
  question_text text,
  raw_answer text,
  is_correct boolean,
  earned_points integer,
  correct_answer text,
  explanation text,
  grading_status text,
  teacher_feedback text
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
    case when l.explanation_policy = 'answer_and_explanation' then q.explanation else null end as explanation,
    coalesce(sa.grading_status, 'auto_graded') as grading_status,
    sa.teacher_feedback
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

revoke all on function public.get_student_quiz_review(uuid) from public, anon;
grant execute on function public.get_student_quiz_review(uuid) to authenticated;

-- =====================================================================
-- 7. Upgrade start_student_quiz_attempt to enforce max_attempts
-- =====================================================================
create or replace function public.start_student_quiz_attempt(p_attempt_id uuid, p_lesson_id uuid)
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_student_id uuid;
  v_lesson public.lessons%rowtype;
  v_attempt public.quiz_attempts%rowtype;
  v_submitted_count integer := 0;
  v_now timestamptz := now();
  v_expires_at timestamptz;
begin
  if public.current_profile_role() <> 'student' then raise exception 'STUDENT_PERMISSION_REQUIRED'; end if;
  select id into v_student_id from public.students where profile_id = public.current_profile_id() and status = 'active' for update;
  select * into v_lesson from public.lessons where id = p_lesson_id;
  if v_student_id is null or v_lesson.id is null or v_lesson.status <> 'published'
    or not exists (
      select 1 from public.student_enrollments se
      where se.student_id = v_student_id and se.academic_year_id = v_lesson.academic_year_id
        and se.grade_id = v_lesson.grade_id and se.status = 'active'
        and (v_lesson.publish_all_in_grade or exists (
          select 1 from public.lesson_classrooms lc
          where lc.lesson_id = v_lesson.id and lc.classroom_id = se.classroom_id
        ))
    ) then raise exception 'LESSON_ACCESS_FORBIDDEN'; end if;

  if v_lesson.opens_at is not null and v_now < v_lesson.opens_at then
    raise exception 'QUIZ_NOT_OPEN_YET';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_student_id::text || ':' || p_lesson_id::text, 0));

  select count(*)::integer into v_submitted_count
  from public.quiz_attempts
  where student_id = v_student_id and lesson_id = p_lesson_id and status = 'submitted';

  -- Enforce max_attempts or single-attempt policy
  if v_submitted_count > 0 and (
    not coalesce(v_lesson.allow_retake, false)
    or (v_lesson.max_attempts is not null and v_submitted_count >= v_lesson.max_attempts)
  ) then
    select * into v_attempt from public.quiz_attempts
    where student_id = v_student_id and lesson_id = p_lesson_id and status = 'submitted'
    order by submitted_at desc nulls last, started_at desc limit 1;
    return to_jsonb(v_attempt) || jsonb_build_object('server_now', v_now);
  end if;

  -- Resume existing in-progress attempt
  select * into v_attempt from public.quiz_attempts
  where student_id = v_student_id and lesson_id = p_lesson_id and status = 'in_progress'
  order by started_at desc limit 1;
  if found then
    return to_jsonb(v_attempt) || jsonb_build_object('server_now', v_now);
  end if;

  if v_lesson.due_at is not null and v_lesson.late_policy = 'block_after_due' and v_now > v_lesson.due_at then
    raise exception 'QUIZ_CLOSED_AFTER_DUE';
  end if;

  v_expires_at := case when v_lesson.time_limit_minutes is not null
    then v_now + make_interval(mins => v_lesson.time_limit_minutes)
    else null end;

  insert into public.quiz_attempts(
    id, student_id, lesson_id, academic_year_id, status, current_question_index,
    draft_answers, max_score, unanswered_count, expires_at
  )
  select p_attempt_id, v_student_id, p_lesson_id, v_lesson.academic_year_id, 'in_progress', 0, '{}'::jsonb,
    coalesce(sum(q.points), 0), count(q.id)::integer, v_expires_at
  from public.questions q where q.lesson_id = p_lesson_id
  returning * into v_attempt;
  return to_jsonb(v_attempt) || jsonb_build_object('server_now', v_now);
end;
$$;

-- =====================================================================
-- 8. Upgrade submit_student_quiz_attempt for matching & written answers
-- =====================================================================
create or replace function public.submit_student_quiz_attempt(p_attempt_id uuid, p_draft_answers jsonb)
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_attempt public.quiz_attempts%rowtype;
  v_lesson public.lessons%rowtype;
  v_student_id uuid;
  v_question record;
  v_raw text;
  v_normalized text;
  v_correct boolean;
  v_earned integer;
  v_grading_status text;
  v_score integer := 0;
  v_max_score integer := 0;
  v_correct_count integer := 0;
  v_wrong_count integer := 0;
  v_unanswered_count integer := 0;
  v_pending_review_count integer := 0;
  v_submitted_at timestamptz := now();
  v_is_late boolean := false;
  v_late_by_seconds integer := 0;
  v_submitted_reason text := 'manual';
  v_expected numeric;
  v_given numeric;
  v_pair jsonb;
  v_user_map jsonb;
  v_all_match boolean;
  v_pair_count integer;
begin
  if public.current_profile_role() <> 'student' then raise exception 'STUDENT_PERMISSION_REQUIRED'; end if;
  select id into v_student_id from public.students where profile_id = public.current_profile_id() and status = 'active' for update;
  select * into v_attempt from public.quiz_attempts where id = p_attempt_id for update;
  if not found or v_attempt.student_id <> v_student_id then raise exception 'ATTEMPT_NOT_FOUND'; end if;
  if v_attempt.status = 'submitted' then return to_jsonb(v_attempt) || jsonb_build_object('server_now', v_submitted_at); end if;
  if pg_column_size(p_draft_answers) > 262144 then raise exception 'INVALID_ANSWERS_TOO_LARGE'; end if;

  select * into v_lesson from public.lessons where id = v_attempt.lesson_id;
  if v_lesson.id is null or v_lesson.status <> 'published'
    or not exists (
      select 1 from public.student_enrollments se
      where se.student_id = v_student_id and se.academic_year_id = v_lesson.academic_year_id
        and se.grade_id = v_lesson.grade_id and se.status = 'active'
        and (v_lesson.publish_all_in_grade or exists (
          select 1 from public.lesson_classrooms lc
          where lc.lesson_id = v_lesson.id and lc.classroom_id = se.classroom_id
        ))
    ) then raise exception 'LESSON_ACCESS_FORBIDDEN'; end if;

  if v_attempt.expires_at is not null and v_submitted_at >= v_attempt.expires_at then
    v_submitted_reason := 'time_expired';
  end if;

  if v_lesson.due_at is not null and v_submitted_at > v_lesson.due_at then
    v_is_late := true;
    v_late_by_seconds := greatest(0, floor(extract(epoch from (v_submitted_at - v_lesson.due_at)))::integer);
  end if;

  for v_question in select id, question_type, correct_answer, matching_pairs, tolerance, points
    from public.questions where lesson_id = v_lesson.id order by order_index
  loop
    v_max_score := v_max_score + v_question.points;
    v_raw := coalesce(p_draft_answers->>v_question.id::text, '');
    v_normalized := btrim(v_raw);
    v_correct := false;
    v_earned := 0;
    v_grading_status := 'auto_graded';

    if v_normalized = '' then
      v_unanswered_count := v_unanswered_count + 1;
      v_normalized := '';
    elsif v_question.question_type = 'written' then
      v_grading_status := 'pending_review';
      v_pending_review_count := v_pending_review_count + 1;
    elsif v_question.question_type = 'matching' then
      v_all_match := true;
      v_pair_count := 0;
      begin
        v_user_map := v_raw::jsonb;
        if jsonb_typeof(v_user_map) <> 'object' then
          v_all_match := false;
        else
          for v_pair in select value from jsonb_array_elements(coalesce(v_question.matching_pairs, '[]'::jsonb))
          loop
            v_pair_count := v_pair_count + 1;
            if btrim(coalesce(v_user_map->>(v_pair->>'left'), '')) is distinct from btrim(coalesce(v_pair->>'right', '')) then
              v_all_match := false;
            end if;
          end loop;
        end if;
      exception when invalid_text_representation then
        v_all_match := false;
      end;
      v_correct := v_all_match and v_pair_count > 0;
      if v_correct then v_earned := v_question.points; end if;
    elsif v_question.question_type = 'multiple_choice' then
      v_correct := btrim(v_raw) = btrim(v_question.correct_answer);
      if v_correct then v_earned := v_question.points; end if;
    else
      v_normalized := regexp_replace(translate(v_raw, '๐๑๒๓๔๕๖๗๘๙', '0123456789'), '[[:space:],]', '', 'g');
      if v_normalized ~ '^[+-]?([0-9]+([.][0-9]+)?|[.][0-9]+)$' then
        begin
          v_given := v_normalized::numeric;
          v_expected := regexp_replace(translate(v_question.correct_answer, '๐๑๒๓๔๕๖๗๘๙', '0123456789'), '[[:space:],]', '', 'g')::numeric;
          v_correct := abs(v_given - v_expected) <= coalesce(v_question.tolerance, 0.000000001);
        exception when numeric_value_out_of_range or invalid_text_representation then
          v_correct := false;
        end;
      end if;
      if v_correct then v_earned := v_question.points; end if;
    end if;

    if v_grading_status = 'auto_graded' then
      if v_correct then v_score := v_score + v_earned; v_correct_count := v_correct_count + 1;
      elsif v_raw <> '' then v_wrong_count := v_wrong_count + 1; end if;
    end if;

    insert into public.student_answers(
      attempt_id, question_id, raw_answer, normalized_answer, is_correct, earned_points, grading_status
    )
    values (v_attempt.id, v_question.id, v_raw, v_normalized, v_correct, v_earned, v_grading_status)
    on conflict (attempt_id, question_id) do update set
      raw_answer = excluded.raw_answer,
      normalized_answer = excluded.normalized_answer,
      is_correct = excluded.is_correct,
      earned_points = excluded.earned_points,
      grading_status = excluded.grading_status;
  end loop;

  update public.quiz_attempts set status = 'submitted', submitted_at = v_submitted_at,
    draft_answers = coalesce(p_draft_answers, draft_answers), score = v_score,
    max_score = v_max_score, percentage = case when v_max_score > 0 then round(v_score::numeric * 100 / v_max_score)::integer else 0 end,
    correct_count = v_correct_count, wrong_count = v_wrong_count, unanswered_count = v_unanswered_count,
    pending_review_count = v_pending_review_count,
    is_late = v_is_late, late_by_seconds = v_late_by_seconds, submitted_reason = v_submitted_reason
  where id = v_attempt.id returning * into v_attempt;

  insert into public.scores(student_id, lesson_id, academic_year_id, best_score, max_score, attempts_count, last_submitted_at)
  values (v_student_id, v_lesson.id, v_lesson.academic_year_id, v_score, v_max_score, 1, v_submitted_at)
  on conflict (student_id, lesson_id) do update set best_score = greatest(public.scores.best_score, excluded.best_score),
    max_score = excluded.max_score, attempts_count = public.scores.attempts_count + 1, last_submitted_at = excluded.last_submitted_at;
  update public.students set total_score = coalesce((
    select sum(sc.best_score)::integer from public.scores sc
    where sc.student_id = v_student_id and sc.academic_year_id = v_lesson.academic_year_id
  ), 0) where id = v_student_id;
  return to_jsonb(v_attempt) || jsonb_build_object('server_now', v_submitted_at);
end;
$$;

-- =====================================================================
-- 9. Teacher/Admin RPC to grade written answers & recompute totals
-- =====================================================================
create or replace function public.teacher_grade_written_answer(
  p_attempt_id uuid,
  p_question_id uuid,
  p_earned_points integer,
  p_feedback text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text := current_profile_role();
  v_profile_id uuid := current_profile_id();
  v_school_id uuid := current_profile_school_id();
  v_attempt public.quiz_attempts%rowtype;
  v_student public.students%rowtype;
  v_question public.questions%rowtype;
  v_new_score integer := 0;
  v_pending integer := 0;
  v_correct_cnt integer := 0;
  v_wrong_cnt integer := 0;
  v_best integer := 0;
begin
  if v_role not in ('teacher', 'admin') then
    raise exception 'STAFF_PERMISSION_REQUIRED';
  end if;

  select * into v_attempt from public.quiz_attempts where id = p_attempt_id for update;
  if not found or v_attempt.status <> 'submitted' then
    raise exception 'ATTEMPT_NOT_FOUND';
  end if;

  select * into v_student from public.students where id = v_attempt.student_id;
  if not found or v_student.school_id is distinct from v_school_id then
    raise exception 'CROSS_SCHOOL_ACCESS_FORBIDDEN';
  end if;

  if v_role = 'teacher' and not exists (
    select 1
    from public.student_enrollments se
    join public.teacher_classrooms tc
      on tc.classroom_id = se.classroom_id
      and tc.academic_year_id = se.academic_year_id
    join public.teachers t on t.id = tc.teacher_id
    where se.student_id = v_student.id
      and se.academic_year_id = v_attempt.academic_year_id
      and t.profile_id = v_profile_id
  ) then
    raise exception 'FORBIDDEN_CLASSROOM';
  end if;

  select * into v_question from public.questions
  where id = p_question_id and lesson_id = v_attempt.lesson_id;
  if not found then
    raise exception 'QUESTION_NOT_FOUND';
  end if;

  if p_earned_points < 0 or p_earned_points > v_question.points then
    raise exception 'INVALID_POINTS_RANGE';
  end if;

  update public.student_answers
  set earned_points = p_earned_points,
      is_correct = (p_earned_points >= v_question.points),
      grading_status = 'teacher_graded',
      teacher_feedback = left(coalesce(btrim(p_feedback), ''), 1000),
      graded_at = now(),
      graded_by_profile_id = v_profile_id
  where attempt_id = p_attempt_id
    and question_id = p_question_id;

  select
    coalesce(sum(earned_points), 0)::integer,
    count(*) filter (where grading_status = 'pending_review')::integer,
    count(*) filter (where grading_status <> 'pending_review' and is_correct)::integer,
    count(*) filter (where grading_status <> 'pending_review' and not is_correct and btrim(raw_answer) <> '')::integer
  into v_new_score, v_pending, v_correct_cnt, v_wrong_cnt
  from public.student_answers
  where attempt_id = p_attempt_id;

  update public.quiz_attempts
  set score = v_new_score,
      percentage = case when max_score > 0 then round(v_new_score::numeric * 100 / max_score)::integer else 0 end,
      correct_count = v_correct_cnt,
      wrong_count = v_wrong_cnt,
      pending_review_count = v_pending
  where id = p_attempt_id
  returning * into v_attempt;

  select coalesce(max(score), 0)::integer into v_best
  from public.quiz_attempts
  where student_id = v_student.id
    and lesson_id = v_attempt.lesson_id
    and status = 'submitted';

  update public.scores
  set best_score = v_best
  where student_id = v_student.id
    and lesson_id = v_attempt.lesson_id;

  update public.students
  set total_score = coalesce((
    select sum(sc.best_score)::integer from public.scores sc
    where sc.student_id = v_student.id and sc.academic_year_id = v_attempt.academic_year_id
  ), 0)
  where id = v_student.id;

  return to_jsonb(v_attempt);
end;
$$;

revoke all on function public.teacher_grade_written_answer(uuid, uuid, integer, text) from public, anon;
grant execute on function public.teacher_grade_written_answer(uuid, uuid, integer, text) to authenticated;
