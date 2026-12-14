-- Backup/restore control plane. Supabase remains the source of truth.
-- Google credentials and backup payloads must never be exposed to client roles.

create table if not exists public.backup_outbox (
  id bigint generated always as identity primary key,
  table_name text not null,
  record_id text not null,
  operation text not null check (operation in ('upsert', 'delete')),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  processed_at timestamptz,
  attempts integer not null default 0,
  last_error text,
  constraint backup_outbox_error_length check (last_error is null or length(last_error) <= 1000)
);

create index if not exists idx_backup_outbox_pending
  on public.backup_outbox (id)
  where processed_at is null;

create table if not exists public.backup_runs (
  backup_id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  backup_type text not null check (backup_type in ('incremental', 'full', 'safety')),
  status text not null check (status in ('pending', 'processing', 'success', 'failed', 'partial_success')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  schema_version text not null default '1.0',
  records_read integer not null default 0,
  records_written integer not null default 0,
  records_failed integer not null default 0,
  spreadsheet_id text,
  error_summary text,
  created_by uuid references public.profiles(id) on delete set null,
  constraint backup_runs_error_length check (error_summary is null or length(error_summary) <= 2000),
  constraint backup_runs_backup_school_unique unique (backup_id, school_id)
);

create index if not exists idx_backup_runs_recent
  on public.backup_runs (started_at desc);

create table if not exists public.restore_runs (
  restore_id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  backup_id uuid not null,
  status text not null check (status in ('pending', 'validating', 'previewed', 'processing', 'success', 'failed', 'partial_success')),
  validation_status text not null default 'pending'
    check (validation_status in ('pending', 'valid', 'invalid')),
  inserted_count integer not null default 0,
  updated_count integer not null default 0,
  skipped_count integer not null default 0,
  failed_count integer not null default 0,
  safety_backup_id uuid,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  error_summary text,
  admin_profile_id uuid not null references public.profiles(id) on delete restrict,
  constraint restore_runs_error_length check (error_summary is null or length(error_summary) <= 2000),
  constraint restore_runs_source_same_school_fk
    foreign key (backup_id, school_id)
    references public.backup_runs(backup_id, school_id)
    on delete restrict,
  constraint restore_runs_safety_same_school_fk
    foreign key (safety_backup_id, school_id)
    references public.backup_runs(backup_id, school_id)
    on delete restrict
);

create index if not exists idx_restore_runs_recent
  on public.restore_runs (started_at desc);

alter table public.backup_outbox enable row level security;
alter table public.backup_runs enable row level security;
alter table public.restore_runs enable row level security;

revoke all on public.backup_outbox from public, anon, authenticated;
revoke all on public.backup_runs from public, anon, authenticated;
revoke all on public.restore_runs from public, anon, authenticated;
grant all on public.backup_outbox to service_role;
grant all on public.backup_runs to service_role;
grant all on public.restore_runs to service_role;
grant usage, select on sequence public.backup_outbox_id_seq to service_role;

create or replace function public.enqueue_backup_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  source_row jsonb;
  safe_payload jsonb;
  source_id text;
  source_operation text;
begin
  if tg_op = 'DELETE' then
    source_row := to_jsonb(old);
    source_operation := 'delete';
  else
    source_row := to_jsonb(new);
    source_operation := 'upsert';
  end if;

  if tg_table_name = 'teacher_grades' then
    source_id := (source_row->>'teacher_id') || ':' || (source_row->>'grade_id');
  elsif tg_table_name = 'teacher_classrooms' then
    source_id := (source_row->>'teacher_id') || ':' || (source_row->>'classroom_id');
  elsif tg_table_name = 'lesson_classrooms' then
    source_id := (source_row->>'lesson_id') || ':' || (source_row->>'classroom_id');
  else
    source_id := source_row->>'id';
  end if;

  if source_id is null or source_id = '' then
    raise exception 'Cannot identify primary key for backup table %', tg_table_name;
  end if;

  if source_operation = 'delete' then
    safe_payload := jsonb_build_object('record_id', source_id);
  else
    select coalesce(jsonb_object_agg(entry.key, entry.value), '{}'::jsonb)
      into safe_payload
      from jsonb_each(source_row) as entry
      where lower(entry.key) !~ '(pin|password|token|secret|credential|private.?key|access.?key)';
  end if;

  insert into public.backup_outbox (table_name, record_id, operation, payload)
  values (tg_table_name, source_id, source_operation, safe_payload);

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.enqueue_backup_change() from public, anon, authenticated;

-- Credential-bearing profiles are deliberately excluded. Student pin_hash is removed
-- from the outbox payload by the deny-list above.
do $$
declare
  target_table text;
begin
  foreach target_table in array array[
    'academic_years',
    'grades',
    'classrooms',
    'teachers',
    'teacher_grades',
    'teacher_classrooms',
    'students',
    'lessons',
    'lesson_classrooms',
    'questions',
    'quiz_attempts',
    'student_answers',
    'scores'
  ]
  loop
    execute format(
      'drop trigger if exists trg_backup_change on public.%I',
      target_table
    );
    execute format(
      'create trigger trg_backup_change after insert or update or delete on public.%I '
      'for each row execute function public.enqueue_backup_change()',
      target_table
    );
  end loop;
end;
$$;
