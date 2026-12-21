# PHASE 7.2 Supabase setup

The application defaults to LocalStorage demo mode. Supabase mode is selected when both frontend Supabase variables are present.

## Frontend configuration

Copy `.env.example` to `.env.local` and set:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY` (the public anon/publishable key only)
- `VITE_SUPABASE_SCHOOL_CODE` (the school code used by the public student login directory)

Never put `SUPABASE_SERVICE_ROLE_KEY` in a `VITE_` variable or frontend file.

## Database and Edge Function

Link the Supabase CLI to the intended project, review the SQL files in `supabase/migrations/`, then apply them with `npx supabase db push`. Deploy the Edge Functions from the project root with:

```powershell
npx supabase functions deploy student-pin-auth --no-verify-jwt
npx supabase functions deploy staff-admin
```

`student-pin-auth` is public and applies its own PIN throttling. `staff-admin` requires a signed-in administrator JWT. This code change does not apply migrations or deploy functions to a remote database.

Supabase student self-registration requires the join code for the selected classroom. Share that code only with students authorized to join the class; it is not returned by the public classroom directory.

Deploy the `student-pin-auth` and `staff-admin` functions. Configure their server environment through Supabase Edge Function secrets: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `APP_ORIGIN`. Set `APP_ORIGIN` to the exact deployed app origin(s), comma separated if needed. The service role is only used server-side. Student PIN failures are throttled in the database, new PINs use PBKDF2, and legacy demo hashes are upgraded after successful verification. The staff function requires an administrator JWT and creates teacher Auth/profile records.

## Staff accounts

Teacher and administrator sign-in uses Supabase Auth email/password. Create the first administrator Auth user through the Supabase dashboard or a trusted provisioning process, then associate it with an `admin` `profiles` row. The authenticated administrator can create teacher accounts in LUMIO. Create only one administrator profile per school; the database migration enforces the unique administrator constraint. Public sign-up for staff/admin is not implemented.

## Current integration boundary

The browser adapter maps the existing relational tables and writes changed school/academic/classroom/student/lesson data under RLS. Student lesson/question delivery, draft saving, and grading use server-side RPCs; correct answers are not returned before submission. Validate role-specific RLS and the RPC migrations on a staging project before using Supabase mode with real students.
