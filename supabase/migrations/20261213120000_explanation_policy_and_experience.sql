-- Migration: 3-mode Lesson Explanation Policy & Education Level Experience Compatibility
-- Safe additive migration: preserves all existing lessons and backfills explanation_policy.

alter table public.lessons
  add column if not exists explanation_policy text not null default 'answer_and_explanation'
    check (explanation_policy in ('answer_and_explanation', 'answer_only', 'hidden'));

update public.lessons
set explanation_policy = case
  when show_explanations = false then 'hidden'
  else 'answer_and_explanation'
end
where explanation_policy = 'answer_and_explanation' and show_explanations = false;

-- Server-side RPC / View helper for fetching student-safe quiz results without leaking hidden answers
create or replace function public.get_student_quiz_review(p_attempt_id uuid)
returns table (
  question_id uuid,
  question_text text,
  raw_answer text,
  is_correct boolean,
  earned_points integer,
  correct_answer text,
  explanation text
)
language sql stable security definer set search_path = public, pg_temp as $$
  select
    q.id as question_id,
    q.question_text,
    sa.raw_answer,
    sa.is_correct,
    sa.earned_points,
    case when l.explanation_policy in ('answer_only', 'answer_and_explanation') then q.correct_answer else null end as correct_answer,
    case when l.explanation_policy = 'answer_and_explanation' then q.explanation else null end as explanation
  from public.quiz_attempts qa
  join public.lessons l on l.id = qa.lesson_id
  join public.questions q on q.lesson_id = l.id
  left join public.student_answers sa on sa.attempt_id = qa.id and sa.question_id = q.id
  join public.students s on s.id = qa.student_id
  where qa.id = p_attempt_id
    and qa.status = 'submitted'
    and current_profile_role() = 'student'
    and s.profile_id = current_profile_id()
    and s.status = 'active';
$$;
