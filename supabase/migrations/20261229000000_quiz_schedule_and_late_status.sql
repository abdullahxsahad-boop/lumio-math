-- Timed quiz schedule, availability window (days/hours/minutes -> due_at),
-- late policy, and optional per-attempt countdown timer.
-- All new columns are backward-compatible so existing lessons stay kind='lesson'
-- with no deadline and no time limit.

alter table public.lessons
  add column if not exists kind text not null default 'lesson',
  add column if not exists opens_at timestamptz,
  add column if not exists duration_days integer,
  add column if not exists duration_hours integer,
  add column if not exists duration_minutes integer,
  add column if not exists due_at timestamptz,
  add column if not exists late_policy text not null default 'allow_late',
  add column if not exists time_limit_minutes integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'lessons_kind_check'
  ) then
    alter table public.lessons
      add constraint lessons_kind_check check (kind in ('lesson', 'quiz'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'lessons_late_policy_check'
  ) then
    alter table public.lessons
      add constraint lessons_late_policy_check check (late_policy in ('allow_late', 'block_after_due'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'lessons_duration_non_negative_check'
  ) then
    alter table public.lessons
      add constraint lessons_duration_non_negative_check check (
        (duration_days is null or (duration_days >= 0 and duration_days <= 365))
        and (duration_hours is null or (duration_hours >= 0 and duration_hours <= 23))
        and (duration_minutes is null or (duration_minutes >= 0 and duration_minutes <= 59))
        and (time_limit_minutes is null or (time_limit_minutes >= 1 and time_limit_minutes <= 1440))
      );
  end if;
end;
$$;

alter table public.quiz_attempts
  add column if not exists expires_at timestamptz,
  add column if not exists is_late boolean not null default false,
  add column if not exists late_by_seconds integer not null default 0,
  add column if not exists submitted_reason text not null default 'manual';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'quiz_attempts_submitted_reason_check'
  ) then
    alter table public.quiz_attempts
      add constraint quiz_attempts_submitted_reason_check check (submitted_reason in ('manual', 'time_expired'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'quiz_attempts_late_by_non_negative_check'
  ) then
    alter table public.quiz_attempts
      add constraint quiz_attempts_late_by_non_negative_check check (late_by_seconds >= 0);
  end if;
end;
$$;

-- Server-authoritative visible lessons with server_now attached.
create or replace function public.get_student_visible_lessons()
returns setof jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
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
  where public.current_profile_role() = 'student'
    and s.status = 'active'
    and l.school_id = s.school_id
    and l.status = 'published'
    and (l.publish_all_in_grade or exists (
      select 1 from public.lesson_classrooms lc
      where lc.lesson_id = l.id and lc.classroom_id = se.classroom_id
    ));
$$;

create or replace function public.save_student_quiz_draft(
  p_attempt_id uuid,
  p_lesson_id uuid,
  p_current_question_index integer,
  p_draft_answers jsonb
)
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_student_id uuid;
  v_lesson public.lessons%rowtype;
  v_attempt public.quiz_attempts%rowtype;
  v_question_count integer;
  v_now timestamptz := now();
  v_expires_at timestamptz;
begin
  if public.current_profile_role() <> 'student' then raise exception 'STUDENT_PERMISSION_REQUIRED'; end if;
  select id into v_student_id from public.students where profile_id = public.current_profile_id() and status = 'active';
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

  if jsonb_typeof(coalesce(p_draft_answers, '{}'::jsonb)) <> 'object' then raise exception 'INVALID_ANSWERS'; end if;
  if pg_column_size(p_draft_answers) > 262144 then raise exception 'INVALID_ANSWERS_TOO_LARGE'; end if;

  if exists (
    select 1 from public.quiz_attempts qa
    join public.lessons lretake on lretake.id = qa.lesson_id
    where qa.student_id = v_student_id and qa.lesson_id = p_lesson_id and qa.status = 'submitted'
      and qa.id is distinct from p_attempt_id and not lretake.allow_retake
  ) then raise exception 'ATTEMPT_ALREADY_SUBMITTED'; end if;

  select count(*) into v_question_count from public.questions where lesson_id = p_lesson_id;
  if p_current_question_index < 0 or p_current_question_index > greatest(v_question_count - 1, 0) then
    raise exception 'INVALID_QUESTION_INDEX';
  end if;

  select * into v_attempt from public.quiz_attempts where id = p_attempt_id for update;
  if found then
    if v_attempt.student_id <> v_student_id or v_attempt.lesson_id <> p_lesson_id or v_attempt.status <> 'in_progress' then
      raise exception 'ATTEMPT_NOT_EDITABLE';
    end if;
    if v_attempt.expires_at is not null and v_now > (v_attempt.expires_at + interval '10 seconds') then
      raise exception 'ATTEMPT_TIME_EXPIRED';
    end if;
    update public.quiz_attempts set current_question_index = p_current_question_index,
      draft_answers = coalesce(p_draft_answers, '{}'::jsonb)
    where id = p_attempt_id returning * into v_attempt;
  else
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
    select p_attempt_id, v_student_id, p_lesson_id, v_lesson.academic_year_id, 'in_progress', p_current_question_index,
      coalesce(p_draft_answers, '{}'::jsonb), coalesce(sum(q.points), 0), count(q.id)::integer, v_expires_at
    from public.questions q where q.lesson_id = p_lesson_id
    returning * into v_attempt;
  end if;
  return to_jsonb(v_attempt) || jsonb_build_object('server_now', v_now);
end;
$$;

create or replace function public.start_student_quiz_attempt(p_attempt_id uuid, p_lesson_id uuid)
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_student_id uuid;
  v_lesson public.lessons%rowtype;
  v_attempt public.quiz_attempts%rowtype;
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

  -- One submitted attempt per student per lesson unless allow_retake is enabled.
  select * into v_attempt from public.quiz_attempts
  where student_id = v_student_id and lesson_id = p_lesson_id and status = 'submitted'
  order by submitted_at desc nulls last, started_at desc limit 1;
  if found and not coalesce(v_lesson.allow_retake, false) then
    return to_jsonb(v_attempt) || jsonb_build_object('server_now', v_now);
  end if;

  -- Resume existing in-progress attempt if present.
  select * into v_attempt from public.quiz_attempts
  where student_id = v_student_id and lesson_id = p_lesson_id and status = 'in_progress'
  order by started_at desc limit 1;
  if found then
    return to_jsonb(v_attempt) || jsonb_build_object('server_now', v_now);
  end if;

  -- Block starting a NEW attempt after due date if teacher chose block_after_due.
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
  v_score integer := 0;
  v_max_score integer := 0;
  v_correct_count integer := 0;
  v_wrong_count integer := 0;
  v_unanswered_count integer := 0;
  v_submitted_at timestamptz := now();
  v_is_late boolean := false;
  v_late_by_seconds integer := 0;
  v_submitted_reason text := 'manual';
  v_expected numeric;
  v_given numeric;
begin
  if public.current_profile_role() <> 'student' then raise exception 'STUDENT_PERMISSION_REQUIRED'; end if;
  select id into v_student_id from public.students where profile_id = public.current_profile_id() and status = 'active' for update;
  select * into v_attempt from public.quiz_attempts where id = p_attempt_id for update;
  if not found or v_attempt.student_id <> v_student_id then raise exception 'ATTEMPT_NOT_FOUND'; end if;
  if v_attempt.status = 'submitted' then return to_jsonb(v_attempt) || jsonb_build_object('server_now', v_submitted_at); end if;
  if pg_column_size(p_draft_answers) > 262144 then raise exception 'INVALID_ANSWERS_TOO_LARGE'; end if;

  if exists (
    select 1 from public.quiz_attempts qa
    join public.lessons lretake on lretake.id = qa.lesson_id
    where qa.student_id = v_student_id and qa.lesson_id = v_attempt.lesson_id
      and qa.status = 'submitted' and qa.id <> v_attempt.id and not lretake.allow_retake
  ) then raise exception 'ATTEMPT_ALREADY_SUBMITTED'; end if;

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

  -- Check if attempt timer expired (allow a 10-second network grace window).
  if v_attempt.expires_at is not null and v_submitted_at >= v_attempt.expires_at then
    v_submitted_reason := 'time_expired';
  end if;

  -- Server-authoritative late calculation based on lesson due_at.
  if v_lesson.due_at is not null and v_submitted_at > v_lesson.due_at then
    v_is_late := true;
    v_late_by_seconds := greatest(0, floor(extract(epoch from (v_submitted_at - v_lesson.due_at)))::integer);
  end if;

  for v_question in select id, question_type, correct_answer, tolerance, points
    from public.questions where lesson_id = v_lesson.id order by order_index
  loop
    v_max_score := v_max_score + v_question.points;
    v_raw := coalesce(p_draft_answers->>v_question.id::text, '');
    v_normalized := btrim(v_raw);
    v_correct := false;
    v_earned := 0;
    if v_normalized = '' then
      v_unanswered_count := v_unanswered_count + 1;
      v_normalized := '';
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
    if v_correct then v_score := v_score + v_earned; v_correct_count := v_correct_count + 1;
    elsif v_raw <> '' then v_wrong_count := v_wrong_count + 1; end if;
    insert into public.student_answers(attempt_id, question_id, raw_answer, normalized_answer, is_correct, earned_points)
      values (v_attempt.id, v_question.id, v_raw, v_normalized, v_correct, v_earned)
      on conflict (attempt_id, question_id) do update set raw_answer = excluded.raw_answer,
        normalized_answer = excluded.normalized_answer, is_correct = excluded.is_correct, earned_points = excluded.earned_points;
  end loop;

  update public.quiz_attempts set status = 'submitted', submitted_at = v_submitted_at,
    draft_answers = coalesce(p_draft_answers, draft_answers), score = v_score,
    max_score = v_max_score, percentage = case when v_max_score > 0 then round(v_score::numeric * 100 / v_max_score)::integer else 0 end,
    correct_count = v_correct_count, wrong_count = v_wrong_count, unanswered_count = v_unanswered_count,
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

revoke all on function public.get_student_visible_lessons() from public, anon;
revoke all on function public.save_student_quiz_draft(uuid, uuid, integer, jsonb) from public, anon;
revoke all on function public.start_student_quiz_attempt(uuid, uuid) from public, anon;
revoke all on function public.submit_student_quiz_attempt(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.get_student_visible_lessons() to authenticated;
grant execute on function public.save_student_quiz_draft(uuid, uuid, integer, jsonb) to authenticated;
grant execute on function public.start_student_quiz_attempt(uuid, uuid) to authenticated;
-- submit stays revoked for direct client calls; submit_student_quiz_attempt_guarded delegates to it.
grant execute on function public.submit_student_quiz_attempt(uuid, jsonb) to service_role;
