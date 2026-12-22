-- Weekly limits for self-service credential resets (student PIN via join code).
-- One row per subject_key ('student:<student uuid>' or 'teacher:<email>').

create table if not exists public.credential_reset_requests (
  subject_key text primary key,
  last_requested_at timestamptz not null default now(),
  request_count integer not null default 1 check (request_count >= 1)
);

alter table public.credential_reset_requests enable row level security;
revoke all on table public.credential_reset_requests from public, anon, authenticated;
grant all on table public.credential_reset_requests to service_role;
