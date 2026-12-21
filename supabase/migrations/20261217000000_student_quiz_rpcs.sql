-- Safe student content and server-authoritative quiz lifecycle.
create or replace function public.get_student_visible_lessons()
returns setof jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  select to_jsonb(l) || jsonb_build_object(
    'target_classroom_ids', coalesce((
      select jsonb_agg(lc.classroom_id order by lc.classroom_id)
      from public.lesson_classrooms lc where lc.lesson_id = l.id
    ), '[]'::jsonb)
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

create or replace function public.get_student_visible_questions()
returns setof jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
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
  where public.current_profile_role() = 'student'
    and s.status = 'active'
    and l.school_id = s.school_id
    and l.status = 'published'
    and (l.publish_all_in_grade or exists (
      select 1 from public.lesson_classrooms lc
      where lc.lesson_id = l.id and lc.classroom_id = se.classroom_id
    ))
  order by q.lesson_id, q.order_index;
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
  if jsonb_typeof(coalesce(p_draft_answers, '{}'::jsonb)) <> 'object' then raise exception 'INVALID_ANSWERS'; end if;
  if pg_column_size(p_draft_answers) > 262144 then raise exception 'INVALID_ANSWERS_TOO_LARGE'; end if;
  -- One submitted attempt per student per lesson: no drafting after submission
  -- (a retake must be reset by a teacher/admin deleting the submitted attempt).
  if exists (
    select 1 from public.quiz_attempts
    where student_id = v_student_id and lesson_id = p_lesson_id and status = 'submitted'
      and id is distinct from p_attempt_id
  ) then raise exception 'ATTEMPT_ALREADY_SUBMITTED'; end if;
  select count(*) into v_question_count from public.questions where lesson_id = p_lesson_id;
  if p_current_question_index < 0 or p_current_question_index > greatest(v_question_count - 1, 0) then raise exception 'INVALID_QUESTION_INDEX'; end if;

  select * into v_attempt from public.quiz_attempts where id = p_attempt_id for update;
  if found then
    if v_attempt.student_id <> v_student_id or v_attempt.lesson_id <> p_lesson_id or v_attempt.status <> 'in_progress' then
      raise exception 'ATTEMPT_NOT_EDITABLE';
    end if;
    update public.quiz_attempts set current_question_index = p_current_question_index,
      draft_answers = coalesce(p_draft_answers, '{}'::jsonb)
    where id = p_attempt_id returning * into v_attempt;
  else
    insert into public.quiz_attempts(id, student_id, lesson_id, academic_year_id, status, current_question_index, draft_answers, max_score, unanswered_count)
    select p_attempt_id, v_student_id, p_lesson_id, v_lesson.academic_year_id, 'in_progress', p_current_question_index,
      coalesce(p_draft_answers, '{}'::jsonb), coalesce(sum(q.points), 0), count(q.id)::integer
    from public.questions q where q.lesson_id = p_lesson_id
    returning * into v_attempt;
  end if;
  return to_jsonb(v_attempt);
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
  perform pg_advisory_xact_lock(hashtextextended(v_student_id::text || ':' || p_lesson_id::text, 0));
  -- One submitted attempt per student per lesson: return it (for review) instead of starting a retake.
  select * into v_attempt from public.quiz_attempts
  where student_id = v_student_id and lesson_id = p_lesson_id and status = 'submitted'
  order by submitted_at desc nulls last, started_at desc limit 1;
  if found then return to_jsonb(v_attempt); end if;
  select * into v_attempt from public.quiz_attempts
  where student_id = v_student_id and lesson_id = p_lesson_id and status = 'in_progress'
  order by started_at desc limit 1;
  if found then return to_jsonb(v_attempt); end if;
  insert into public.quiz_attempts(id, student_id, lesson_id, academic_year_id, status, current_question_index, draft_answers, max_score, unanswered_count)
  select p_attempt_id, v_student_id, p_lesson_id, v_lesson.academic_year_id, 'in_progress', 0, '{}'::jsonb,
    coalesce(sum(q.points), 0), count(q.id)::integer
  from public.questions q where q.lesson_id = p_lesson_id
  returning * into v_attempt;
  return to_jsonb(v_attempt);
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
  v_expected numeric;
  v_given numeric;
begin
  if public.current_profile_role() <> 'student' then raise exception 'STUDENT_PERMISSION_REQUIRED'; end if;
  select id into v_student_id from public.students where profile_id = public.current_profile_id() and status = 'active' for update;
  select * into v_attempt from public.quiz_attempts where id = p_attempt_id for update;
  if not found or v_attempt.student_id <> v_student_id then raise exception 'ATTEMPT_NOT_FOUND'; end if;
  if v_attempt.status = 'submitted' then return to_jsonb(v_attempt); end if;
  if pg_column_size(p_draft_answers) > 262144 then raise exception 'INVALID_ANSWERS_TOO_LARGE'; end if;
  -- One submitted attempt per student per lesson (enforced again by the
  -- unique partial index below against concurrent submits).
  if exists (
    select 1 from public.quiz_attempts
    where student_id = v_student_id and lesson_id = v_attempt.lesson_id
      and status = 'submitted' and id <> v_attempt.id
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
    correct_count = v_correct_count, wrong_count = v_wrong_count, unanswered_count = v_unanswered_count
  where id = v_attempt.id returning * into v_attempt;

  insert into public.scores(student_id, lesson_id, academic_year_id, best_score, max_score, attempts_count, last_submitted_at)
  values (v_student_id, v_lesson.id, v_lesson.academic_year_id, v_score, v_max_score, 1, v_submitted_at)
  on conflict (student_id, lesson_id) do update set best_score = greatest(public.scores.best_score, excluded.best_score),
    max_score = excluded.max_score, attempts_count = public.scores.attempts_count + 1, last_submitted_at = excluded.last_submitted_at;
  update public.students set total_score = coalesce((
    select sum(sc.best_score)::integer from public.scores sc
    where sc.student_id = v_student_id and sc.academic_year_id = v_lesson.academic_year_id
  ), 0) where id = v_student_id;
  return to_jsonb(v_attempt);
end;
$$;

-- DB-level backstop for the one-submitted-attempt policy (concurrent submits).
-- NOTE: on a database that already contains duplicate submitted attempts this
-- index creation fails; de-duplicate (keep the earliest submitted attempt per
-- student/lesson) before running. On a fresh staging database it is a no-op risk.
create unique index if not exists idx_quiz_attempts_single_submitted_per_lesson
  on public.quiz_attempts (student_id, lesson_id)
  where (status = 'submitted');

revoke all on function public.get_student_visible_lessons() from public, anon;
revoke all on function public.get_student_visible_questions() from public, anon;
revoke all on function public.save_student_quiz_draft(uuid, uuid, integer, jsonb) from public, anon;
revoke all on function public.start_student_quiz_attempt(uuid, uuid) from public, anon;
revoke all on function public.submit_student_quiz_attempt(uuid, jsonb) from public, anon;
grant execute on function public.get_student_visible_lessons() to authenticated;
grant execute on function public.get_student_visible_questions() to authenticated;
grant execute on function public.save_student_quiz_draft(uuid, uuid, integer, jsonb) to authenticated;
grant execute on function public.start_student_quiz_attempt(uuid, uuid) to authenticated;
grant execute on function public.submit_student_quiz_attempt(uuid, jsonb) to authenticated;
revoke all on function public.get_student_quiz_review(uuid) from public, anon;
grant execute on function public.get_student_quiz_review(uuid) to authenticated;
