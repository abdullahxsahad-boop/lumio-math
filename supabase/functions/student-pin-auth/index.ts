import { createClient } from "npm:@supabase/supabase-js@2";
import { classroomJoinCodeMatches } from "../_shared/classroomJoinCode.ts";
import { handleCorsPreflight, jsonResponse, resolveAllowedOrigin } from "../_shared/http.ts";
import { studentMatchesLoginScope } from "../_shared/studentLoginScope.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const admin = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const json = (body: unknown, status = 200, origin: string | null = null) =>
  jsonResponse(body, status, origin, "POST, OPTIONS");

async function sha256(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hashPin(pin: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 210000 }, key, 256);
  const hex = (bytes: Uint8Array) => [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `pbkdf2$210000$${hex(salt)}$${hex(new Uint8Array(bits))}`;
}

async function verifyPin(pin: string, stored: string): Promise<boolean> {
  const [scheme, iterationsText, saltText, expected] = stored.split("$");
  if (scheme !== "pbkdf2" || !/^[0-9]+$/.test(iterationsText ?? "") || !saltText || !expected) return false;
  const salt = new Uint8Array((saltText.match(/.{2}/g) ?? []).map((part) => Number.parseInt(part, 16)));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: Math.min(600000, Number(iterationsText)) }, key, 256);
  const actual = [...new Uint8Array(bits)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  if (actual.length !== expected.length) return false;
  let difference = 0;
  for (let i = 0; i < actual.length; i++) difference |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return difference === 0;
}

function legacyHash(pin: string): string {
  const salted = `lumio_salt_v1:${pin.trim()}`;
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < salted.length; i++) {
    const ch = salted.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `h_${(h2 >>> 0).toString(16).padStart(8, "0")}${(h1 >>> 0).toString(16).padStart(8, "0")}`;
}

async function issueStudentSession(profileId: string, authUserId: string | null, student: { pin_hash: string }, pin: string) {
  let userId = authUserId;
  const email = `student.${profileId}@auth.lumio.local`;
  const password = `${crypto.randomUUID()}!aA9`;
  if (userId) {
    const updated = await admin.auth.admin.updateUserById(userId, { password });
    if (updated.error) throw updated.error;
  } else {
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (created.error || !created.data.user) throw created.error ?? new Error("AUTH_USER_CREATE_FAILED");
    userId = created.data.user.id;
    const linked = await admin.from("profiles").update({ auth_user_id: userId }).eq("id", profileId);
    if (linked.error) throw linked.error;
  }

  // Upgrade legacy demo hashes on first successful server-side verification.
  if (student.pin_hash.startsWith("h_")) {
    const upgraded = await admin.from("students").update({ pin_hash: await hashPin(pin) }).eq("profile_id", profileId);
    if (upgraded.error) throw upgraded.error;
  }
  const auth = createClient(supabaseUrl, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const signedIn = await auth.auth.signInWithPassword({ email, password });
  if (signedIn.error || !signedIn.data.session) throw signedIn.error ?? new Error("AUTH_SESSION_FAILED");
  return signedIn.data.session;
}

Deno.serve(async (request) => {
  const origin = resolveAllowedOrigin(request.headers.get("origin"));
  if (request.method === "OPTIONS") return handleCorsPreflight(request, "POST, OPTIONS");
  if (request.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405, origin);
  if (!supabaseUrl || !anonKey || !serviceKey) return json({ error: "SERVER_CONFIGURATION_MISSING" }, 503, origin);
  if (!origin) return json({ error: "ORIGIN_FORBIDDEN" }, 403, null);

  try {
    const body = await request.json();
    const action = body?.action;
    if (action === "directory") {
      const code = typeof body?.schoolCode === "string" ? body.schoolCode.trim() : "";
      if (!code) return json({ error: "SCHOOL_CODE_REQUIRED" }, 400, origin);
      const { data: school, error: schoolError } = await admin.from("schools").select("id,name,code,current_academic_year_id").eq("code", code).single();
      if (schoolError || !school) return json({ error: "SCHOOL_NOT_FOUND" }, 404, origin);
      const [yearsResult, gradesResult, roomsResult] = await Promise.all([
        admin.from("academic_years").select("id,school_id,year_label,is_active,status").eq("school_id", school.id),
        admin.from("grades").select("id,school_id,academic_year_id,name,category,order_index,is_active").eq("school_id", school.id),
        admin.from("classrooms").select("id,school_id,academic_year_id,grade_id,room_number,room_name,is_active").eq("school_id", school.id).eq("is_active", true),
      ]);
      const failed = [yearsResult, gradesResult, roomsResult].find((result) => result.error);
      if (failed?.error) throw failed.error;
      return json({ school, academicYears: yearsResult.data, grades: gradesResult.data, classrooms: roomsResult.data }, 200, origin);
    }
    const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const identity = action === "register"
      ? `${String(body?.classroomId ?? "")}:${String(body?.studentCode ?? "").trim().toLowerCase()}`
      : `${String(body?.schoolCode ?? "").trim().toLowerCase()}:${String(body?.classroomId ?? "").trim().toLowerCase()}:${String(body?.studentCode ?? "").trim().toLowerCase()}`;
    const bucket = await sha256(`${ip}:${identity}`);
    const registrationBucket = await sha256(`registration:${ip}:${String(body?.classroomId ?? "")}`);
    const check = async (failure = false, clear = false, bucketKey = bucket) => admin.rpc("check_student_pin_auth_limit", {
      p_bucket_key: bucketKey, p_record_failure: failure, p_clear_failures: clear,
    });
    const initialLimit = await check();
    if (initialLimit.error) throw initialLimit.error;
    if (!initialLimit.data?.[0]?.allowed) return json({ error: "RATE_LIMITED", retryAfter: initialLimit.data?.[0]?.retry_after_seconds ?? 900 }, 429, origin);

    if (action === "register") {
      const { classroomId, joinCode, firstName, lastName, nickname, studentCode, pin } = body ?? {};
      if (![classroomId, joinCode, firstName, lastName, studentCode].every((v) => typeof v === "string" && v.trim()) || joinCode.length > 128 || typeof pin !== "string" || !/^\d{4,6}$/.test(pin)) {
        return json({ error: "INVALID_REGISTRATION" }, 400, origin);
      }
      const { data: room, error: roomError } = await admin.from("classrooms")
        .select("id,school_id,academic_year_id,grade_id,is_active,join_code,schools!inner(code)")
        .eq("id", classroomId).eq("is_active", true).single();
      if (roomError || !room) return json({ error: "REGISTRATION_UNAVAILABLE" }, 400, origin);
      if (!classroomJoinCodeMatches(joinCode, (room as any).join_code)) {
        const failed = await check(true, false, registrationBucket);
        if (failed.error) throw failed.error;
        if (!failed.data?.[0]?.allowed) return json({ error: "RATE_LIMITED", retryAfter: failed.data?.[0]?.retry_after_seconds ?? 900 }, 429, origin);
        return json({ error: "INVALID_REGISTRATION" }, 403, origin);
      }
      const { data: existingStudent, error: existingError } = await admin.from("students")
        .select("id").eq("school_id", room.school_id).eq("student_code", studentCode.trim()).maybeSingle();
      if (existingError) throw existingError;
      if (existingStudent) return json({ error: "STUDENT_ALREADY_REGISTERED" }, 409, origin);
      const schoolCode = (room as any).schools?.code;
      const profileId = crypto.randomUUID();
      const email = `student.${profileId}@auth.lumio.local`;
      const password = `${crypto.randomUUID()}!aA9`;
      const createdAuth = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (createdAuth.error || !createdAuth.data.user) throw createdAuth.error ?? new Error("AUTH_USER_CREATE_FAILED");
      const profile = await admin.from("profiles").insert({ id: profileId, auth_user_id: createdAuth.data.user.id, school_id: room.school_id, role: "student", full_name: `${firstName.trim()} ${lastName.trim()}`.trim() });
      if (profile.error) {
        await admin.auth.admin.deleteUser(createdAuth.data.user.id);
        throw profile.error;
      }
      const student = await admin.from("students").insert({ profile_id: profileId, school_id: room.school_id, academic_year_id: room.academic_year_id, grade_id: room.grade_id, classroom_id: room.id, student_code: studentCode.trim(), first_name: firstName.trim(), last_name: lastName.trim(), nickname: typeof nickname === "string" ? nickname.trim() || null : null, status: "active", pin_hash: await hashPin(pin), total_score: 0 }).select("id").single();
      if (student.error || !student.data) {
        await admin.from("profiles").delete().eq("id", profileId);
        await admin.auth.admin.deleteUser(createdAuth.data.user.id);
        if ((student.error as any)?.code === "23505") return json({ error: "STUDENT_ALREADY_REGISTERED" }, 409, origin);
        throw student.error ?? new Error("STUDENT_CREATE_FAILED");
      }
      const enrollment = await admin.from("student_enrollments").insert({ student_id: student.data.id, school_id: room.school_id, academic_year_id: room.academic_year_id, grade_id: room.grade_id, classroom_id: room.id, status: "active" });
      if (enrollment.error) throw enrollment.error;
      const cleared = await check(false, true);
      if (cleared.error) throw cleared.error;
      const session = await issueStudentSession(profileId, createdAuth.data.user.id, { pin_hash: "" }, pin);
      return json({ session, schoolCode }, 200, origin);
    }

    if (action === "resetPin") {
      const { schoolCode, studentCode, joinCode, newPin } = body ?? {};
      if (
        typeof schoolCode !== "string" || typeof studentCode !== "string" ||
        typeof joinCode !== "string" || !joinCode.trim() ||
        typeof newPin !== "string" || !/^\d{4,6}$/.test(newPin)
      ) {
        return json({ error: "INVALID_RESET_PIN_REQUEST" }, 400, origin);
      }
      const { data: school } = await admin.from("schools").select("id").eq("code", schoolCode.trim()).maybeSingle();
      const { data: student } = school
        ? await admin.from("students").select("id,classroom_id").eq("school_id", school.id).eq("student_code", studentCode.trim()).maybeSingle()
        : { data: null };
      if (!student) return json({ error: "INVALID_RESET_REQUEST" }, 400, origin);
      const { data: room } = await admin.from("classrooms").select("join_code").eq("id", student.classroom_id).maybeSingle();
      if (!room || !classroomJoinCodeMatches(joinCode, room.join_code)) {
        const failed = await check(true);
        if (failed.error) throw failed.error;
        return json({ error: "INVALID_JOIN_CODE" }, 403, origin);
      }
      const subjectKey = `student:${student.id}`;
      const { data: prior } = await admin.from("credential_reset_requests")
        .select("last_requested_at,request_count").eq("subject_key", subjectKey).maybeSingle();
      const weekMs = 7 * 24 * 3600 * 1000;
      if (prior?.last_requested_at) {
        const elapsed = Date.now() - new Date(prior.last_requested_at).getTime();
        if (elapsed < weekMs) {
          return json(
            { error: "RESET_LIMITED", retryAfterDays: Math.max(1, Math.ceil((weekMs - elapsed) / 86400000)) },
            429, origin,
          );
        }
      }
      const updated = await admin.from("students").update({ pin_hash: await hashPin(newPin) }).eq("id", student.id);
      if (updated.error) throw updated.error;
      await admin.from("credential_reset_requests").upsert(
        { subject_key: subjectKey, last_requested_at: new Date().toISOString(), request_count: ((prior?.request_count as number) ?? 0) + 1 },
        { onConflict: "subject_key" },
      );
      await check(false, true);
      return json({ ok: true }, 200, origin);
    }

    if (action !== "login" || typeof body?.schoolCode !== "string" || typeof body?.classroomId !== "string" || !body.classroomId.trim() || typeof body?.studentCode !== "string" || typeof body?.pin !== "string") {
      return json({ error: "INVALID_REQUEST" }, 400, origin);
    }
    const { data: school } = await admin.from("schools").select("id").eq("code", body.schoolCode.trim()).maybeSingle();
    const { data: classroom } = school
      ? await admin.from("classrooms").select("id,school_id,academic_year_id,is_active").eq("id", body.classroomId.trim()).eq("school_id", school.id).eq("is_active", true).maybeSingle()
      : { data: null };
    const { data: student } = school && classroom
      ? await admin.from("students").select("id,profile_id,pin_hash,status,school_id,academic_year_id,classroom_id,profiles!inner(auth_user_id,school_id,role)").eq("school_id", school.id).eq("student_code", body.studentCode.trim()).eq("academic_year_id", classroom.academic_year_id).eq("classroom_id", classroom.id).maybeSingle()
      : { data: null };
    const { data: enrollment } = student && classroom
      ? await admin.from("student_enrollments").select("school_id,academic_year_id,classroom_id,status").eq("student_id", (student as any).id).eq("school_id", school?.id).eq("academic_year_id", classroom.academic_year_id).eq("classroom_id", classroom.id).eq("status", "active").maybeSingle()
      : { data: null };
    const pinHash = (student as any)?.pin_hash as string | undefined;
    const isValid = studentMatchesLoginScope({
      schoolId: school?.id ?? "",
      classroom: classroom as any,
      student: student as any,
      enrollment: enrollment as any,
    }) && Boolean(student && (
      pinHash?.startsWith("h_") ? legacyHash(body.pin) === pinHash : await verifyPin(body.pin, pinHash ?? "")
    ));
    if (!isValid) {
      const failed = await check(true);
      if (failed.error) throw failed.error;
      if (!failed.data?.[0]?.allowed) return json({ error: "RATE_LIMITED", retryAfter: failed.data?.[0]?.retry_after_seconds ?? 900 }, 429, origin);
      return json({ error: "INVALID_CREDENTIALS" }, 401, origin);
    }
    const profile = (student as any).profiles;
    if (profile.role !== "student" || profile.school_id !== school?.id) return json({ error: "INVALID_CREDENTIALS" }, 401, origin);
    const cleared = await check(false, true);
    if (cleared.error) throw cleared.error;
    const session = await issueStudentSession((student as any).profile_id, profile.auth_user_id, { pin_hash: pinHash! }, body.pin);
    return json({ session }, 200, origin);
  } catch (error) {
    console.error("student-pin-auth failed", error instanceof Error ? error.message : "unknown error");
    return json({ error: "AUTH_SERVICE_UNAVAILABLE" }, 500, origin);
  }
});
