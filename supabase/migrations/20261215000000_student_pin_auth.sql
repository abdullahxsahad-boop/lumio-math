-- Server-side PIN authentication throttling. Only service_role can use the RPC.
create table if not exists public.student_pin_auth_attempts (
  bucket_key text primary key,
  window_started_at timestamptz not null default now(),
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  blocked_until timestamptz
);
create index if not exists idx_student_pin_auth_attempts_window
  on public.student_pin_auth_attempts (window_started_at);

alter table public.student_pin_auth_attempts enable row level security;
revoke all on public.student_pin_auth_attempts from public, anon, authenticated;
grant all on public.student_pin_auth_attempts to service_role;

create or replace function public.check_student_pin_auth_limit(
  p_bucket_key text,
  p_record_failure boolean default false,
  p_clear_failures boolean default false
)
returns table (allowed boolean, retry_after_seconds integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_attempt public.student_pin_auth_attempts%rowtype;
  v_now timestamptz := now();
begin
  if auth.role() <> 'service_role' then
    raise exception 'SERVICE_ROLE_REQUIRED';
  end if;
  if p_bucket_key is null or length(p_bucket_key) < 32 or length(p_bucket_key) > 128 then
    raise exception 'INVALID_RATE_LIMIT_BUCKET';
  end if;
  delete from public.student_pin_auth_attempts where window_started_at < v_now - interval '1 day';

  insert into public.student_pin_auth_attempts(bucket_key)
  values (p_bucket_key)
  on conflict (bucket_key) do nothing;

  select * into v_attempt
  from public.student_pin_auth_attempts
  where bucket_key = p_bucket_key
  for update;

  if v_attempt.blocked_until is not null and v_attempt.blocked_until > v_now then
    return query select false, greatest(1, ceil(extract(epoch from (v_attempt.blocked_until - v_now)))::integer);
    return;
  end if;

  if v_attempt.window_started_at < v_now - interval '15 minutes' then
    update public.student_pin_auth_attempts
    set window_started_at = v_now, failed_attempts = 0, blocked_until = null
    where bucket_key = p_bucket_key;
    v_attempt.failed_attempts := 0;
  end if;

  if p_clear_failures then
    update public.student_pin_auth_attempts
    set failed_attempts = 0, blocked_until = null, window_started_at = v_now
    where bucket_key = p_bucket_key;
    return query select true, 0;
    return;
  end if;

  if p_record_failure then
    v_attempt.failed_attempts := v_attempt.failed_attempts + 1;
    update public.student_pin_auth_attempts
    set failed_attempts = v_attempt.failed_attempts,
        blocked_until = case when v_attempt.failed_attempts >= 5 then v_now + interval '15 minutes' else null end
    where bucket_key = p_bucket_key;
    if v_attempt.failed_attempts >= 5 then
      return query select false, 900;
      return;
    end if;
  end if;

  return query select true, 0;
end;
$$;

revoke all on function public.check_student_pin_auth_limit(text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.check_student_pin_auth_limit(text, boolean, boolean) to service_role;
