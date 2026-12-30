import { createClient } from "npm:@supabase/supabase-js@2";
import { classroomJoinCodeMatches } from "../_shared/classroomJoinCode.ts";
import { handleCorsPreflight, jsonResponse, resolveAllowedOrigin } from "../_shared/http.ts";
import { getPinPolicyErrorMessage, isWeakPin, validateStrongPin } from "../_shared/pinPolicy.ts";
import { studentMatchesLoginScope } from "../_shared/studentLoginScope.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const admin = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const json = (body: unknown, status = 200, origin: string | null = null) =>
  jsonResponse(body, status, origin, "POST, OPTIONS");

const GENERIC_RESET_REQUEST_MESSAGE =
  "หากข้อมูลตรงกับบัญชีนักเรียนในห้องเรียนที่เลือก ระบบได้ส่งคำขอแจ้งลืม PIN ไปยังครูประจำห้องและผู้ดูแลระบบแล้ว";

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

async function issueStudentSession(
  profileId: string,
  authUserId: string | null,
  student: { pin_hash: string; pin_version?: number | null },
  pin: string,
) {
  let userId = authUserId;
  const email = `student.${profileId}@auth.lumio.local`;
  const password = `${crypto.randomUUID()}!aA9`;
  const pinVersion = Number(student.pin_version ?? 1) || 1;
  if (userId) {
    const updated = await admin.auth.admin.updateUserById(userId, {
      password,
      app_metadata: { lumio_pv: pinVersion },
    });
    if (updated.error) throw updated.error;
  } else {
    const created = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { lumio_pv: pinVersion },
    });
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

    // 1. Public School Directory (No PII, no join codes!)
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

    // 2. Disable legacy self-reset PIN via shared classroom join_code!
    if (action === "resetPin") {
      return json(
        {
          error: "PIN_SELF_RESET_DISABLED",
          message: "ปิดการรีเซ็ต PIN ด้วยรหัสเข้าห้องเรียนแล้ว กรุณากด \"แจ้งลืม PIN\" เพื่อให้ครูประจำห้องหรือผู้ดูแลระบบอนุมัติ",
        },
        403,
        origin,
      );
    }

    const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const check = async (failure = false, clear = false, bucketKey: string) =>
      admin.rpc("check_student_pin_auth_limit", {
        p_bucket_key: bucketKey,
        p_record_failure: failure,
        p_clear_failures: clear,
      });

    // 3. Authenticated Student: Change Own PIN (required when must_change_pin = true)
    if (action === "changeOwnPin") {
      const authorization = request.headers.get("Authorization");
      if (!authorization?.startsWith("Bearer ")) return json({ error: "AUTHENTICATION_REQUIRED" }, 401, origin);

      const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
        headers: { apikey: anonKey, Authorization: authorization },
      });
      if (!userRes.ok) return json({ error: "INVALID_SESSION" }, 401, origin);
      const authUser = await userRes.json();
      if (typeof authUser?.id !== "string") return json({ error: "INVALID_SESSION" }, 401, origin);

      const { currentPin, newPin } = body ?? {};
      if (typeof currentPin !== "string" || typeof newPin !== "string") {
        return json({ error: "INVALID_PIN_FORMAT", message: getPinPolicyErrorMessage("INVALID_PIN_FORMAT") }, 400, origin);
      }
      const newPinError = validateStrongPin(newPin);
      if (newPinError) {
        return json({ error: newPinError, message: getPinPolicyErrorMessage(newPinError) }, 400, origin);
      }
      if (currentPin.trim() === newPin.trim()) {
        return json({ error: "NEW_PIN_SAME_AS_CURRENT" }, 400, origin);
      }

      const changeBucket = await sha256(`change_pin:${ip}:${authUser.id}`);
      const limit = await check(false, false, changeBucket);
      if (limit.error) throw limit.error;
      if (!limit.data?.[0]?.allowed) {
        return json({ error: "RATE_LIMITED", retryAfter: limit.data?.[0]?.retry_after_seconds ?? 900 }, 429, origin);
      }

      const { data: profile, error: profileErr } = await admin.from("profiles")
        .select("id,school_id,role,auth_user_id").eq("auth_user_id", authUser.id).maybeSingle();
      if (profileErr || !profile || profile.role !== "student") {
        return json({ error: "STUDENT_PERMISSION_REQUIRED" }, 403, origin);
      }

      const { data: student, error: studentErr } = await admin.from("students")
        .select("id,student_code,pin_hash,pin_version,status,must_change_pin,temp_pin_expires_at")
        .eq("profile_id", profile.id).maybeSingle();
      if (studentErr || !student || student.status !== "active") {
        return json({ error: "STUDENT_NOT_FOUND" }, 404, origin);
      }

      // Reject expired temporary PIN even if user still held an open tab.
      if (student.must_change_pin && student.temp_pin_expires_at) {
        if (Date.now() > new Date(student.temp_pin_expires_at).getTime()) {
          return json({ error: "TEMP_PIN_EXPIRED" }, 401, origin);
        }
      }

      const okPin = student.pin_hash.startsWith("h_")
        ? legacyHash(currentPin) === student.pin_hash
        : await verifyPin(currentPin, student.pin_hash);
      if (!okPin) {
        const failed = await check(true, false, changeBucket);
        if (failed.error) throw failed.error;
        if (!failed.data?.[0]?.allowed) {
          return json({ error: "RATE_LIMITED", retryAfter: failed.data?.[0]?.retry_after_seconds ?? 900 }, 429, origin);
        }
        return json({ error: "INVALID_CURRENT_PIN" }, 401, origin);
      }

      const nextVersion = Number(student.pin_version ?? 1) + 1;
      const nowIso = new Date().toISOString();
      const updated = await admin.from("students").update({
        pin_hash: await hashPin(newPin),
        must_change_pin: false,
        temp_pin_expires_at: null,
        pin_changed_at: nowIso,
        pin_version: nextVersion,
      }).eq("id", student.id);
      if (updated.error) throw updated.error;

      await admin.from("pin_reset_audit_logs").insert({
        school_id: profile.school_id,
        student_id: student.id,
        student_code_snapshot: student.student_code,
        action: "student_changed_own_pin",
        actor_profile_id: profile.id,
        actor_role: "student",
      });

      await check(false, true, changeBucket);
      const session = await issueStudentSession(profile.id, profile.auth_user_id, { pin_hash: "", pin_version: nextVersion }, newPin);
      return json({ ok: true, session }, 200, origin);
    }

    // 4. Enumeration-safe Forgot-PIN Request (creates pending request for teacher/admin approval)
    if (action === "requestPinReset") {
      const schoolCode = typeof body?.schoolCode === "string" ? body.schoolCode.trim() : "";
      const classroomId = typeof body?.classroomId === "string" ? body.classroomId.trim() : "";
      const studentCode = typeof body?.studentCode === "string" ? body.studentCode.trim() : "";
      if (!schoolCode || !classroomId || !studentCode) {
        return json({ ok: true, message: GENERIC_RESET_REQUEST_MESSAGE }, 200, origin);
      }

      // Rate-limit per IP + target (prevents spam without leaking whether account exists)
      const ipBucket = await sha256(`pin_reset_ip:${ip}:${schoolCode.toLowerCase()}`);
      const targetBucket = await sha256(`pin_reset_target:${ip}:${classroomId.toLowerCase()}:${studentCode.toLowerCase()}`);
      const ipLimit = await check(false, false, ipBucket);
      if (ipLimit.error) throw ipLimit.error;
      if (!ipLimit.data?.[0]?.allowed) {
        return json({ error: "RATE_LIMITED", retryAfter: ipLimit.data?.[0]?.retry_after_seconds ?? 900 }, 429, origin);
      }
      const targetLimit = await check(true, false, targetBucket);
      if (targetLimit.error) throw targetLimit.error;
      if (!targetLimit.data?.[0]?.allowed) {
        return json({ error: "RATE_LIMITED", retryAfter: targetLimit.data?.[0]?.retry_after_seconds ?? 900 }, 429, origin);
      }

      const { data: school } = await admin.from("schools").select("id").eq("code", schoolCode).maybeSingle();
      const { data: classroom } = school
        ? await admin.from("classrooms").select("id,school_id,academic_year_id,is_active")
            .eq("id", classroomId).eq("school_id", school.id).eq("is_active", true).maybeSingle()
        : { data: null };
      const { data: student } = school && classroom
        ? await admin.from("students").select("id,student_code,school_id,academic_year_id,classroom_id,status")
            .eq("school_id", school.id).eq("academic_year_id", classroom.academic_year_id)
            .eq("classroom_id", classroom.id).eq("student_code", studentCode).eq("status", "active").maybeSingle()
        : { data: null };

      if (student && school && classroom) {
        // Per-student 15-min cooldown + max 1 pending request
        const { data: pending } = await admin.from("pin_reset_requests")
          .select("id,requested_at").eq("student_id", student.id).eq("status", "pending").maybeSingle();
        if (!pending) {
          const { data: recent } = await admin.from("pin_reset_requests")
            .select("requested_at").eq("student_id", student.id)
            .order("requested_at", { ascending: false }).limit(1).maybeSingle();
          const cooldownMs = 15 * 60 * 1000;
          const elapsed = recent?.requested_at ? Date.now() - new Date(recent.requested_at).getTime() : cooldownMs + 1;
          if (elapsed >= cooldownMs) {
            await admin.from("pin_reset_requests").insert({
              school_id: school.id,
              academic_year_id: classroom.academic_year_id,
              classroom_id: classroom.id,
              student_id: student.id,
              status: "pending",
            });
            await admin.from("pin_reset_audit_logs").insert({
              school_id: school.id,
              student_id: student.id,
              student_code_snapshot: student.student_code,
              action: "requested",
              actor_role: "student",
            });
          }
        }
      }

      // ALWAYS return identical response regardless of account existence!
      return json({ ok: true, message: GENERIC_RESET_REQUEST_MESSAGE }, 200, origin);
    }

    const identity = action === "register"
      ? `${String(body?.classroomId ?? "")}:${String(body?.studentCode ?? "").trim().toLowerCase()}`
      : `${String(body?.schoolCode ?? "").trim().toLowerCase()}:${String(body?.classroomId ?? "").trim().toLowerCase()}:${String(body?.studentCode ?? "").trim().toLowerCase()}`;
    const bucket = await sha256(`${ip}:${identity}`);
    const registrationBucket = await sha256(`registration:${ip}:${String(body?.classroomId ?? "")}`);
    const initialLimit = await check(false, false, bucket);
    if (initialLimit.error) throw initialLimit.error;
    if (!initialLimit.data?.[0]?.allowed) {
      return json({ error: "RATE_LIMITED", retryAfter: initialLimit.data?.[0]?.retry_after_seconds ?? 900 }, 429, origin);
    }

    // 5. Self-registration (student chooses own PIN -> must_change_pin = false)
    if (action === "register") {
      const { classroomId, joinCode, firstName, lastName, nickname, studentCode, pin } = body ?? {};
      if (![classroomId, joinCode, firstName, lastName, studentCode].every((v) => typeof v === "string" && v.trim()) || joinCode.length > 128 || typeof pin !== "string") {
        return json({ error: "INVALID_REGISTRATION" }, 400, origin);
      }
      const registerPinError = validateStrongPin(pin);
      if (registerPinError) {
        return json({ error: registerPinError, message: getPinPolicyErrorMessage(registerPinError) }, 400, origin);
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
      const createdAuth = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        app_metadata: { lumio_pv: 1 },
      });
      if (createdAuth.error || !createdAuth.data.user) throw createdAuth.error ?? new Error("AUTH_USER_CREATE_FAILED");
      const profile = await admin.from("profiles").insert({ id: profileId, auth_user_id: createdAuth.data.user.id, school_id: room.school_id, role: "student", full_name: `${firstName.trim()} ${lastName.trim()}`.trim() });
      if (profile.error) {
        await admin.auth.admin.deleteUser(createdAuth.data.user.id);
        throw profile.error;
      }
      const student = await admin.from("students").insert({
        profile_id: profileId,
        school_id: room.school_id,
        academic_year_id: room.academic_year_id,
        grade_id: room.grade_id,
        classroom_id: room.id,
        student_code: studentCode.trim(),
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        nickname: typeof nickname === "string" ? nickname.trim() || null : null,
        status: "active",
        pin_hash: await hashPin(pin),
        total_score: 0,
        must_change_pin: false,
        pin_version: 1,
        pin_changed_at: new Date().toISOString(),
      }).select("id").single();
      if (student.error || !student.data) {
        await admin.from("profiles").delete().eq("id", profileId);
        await admin.auth.admin.deleteUser(createdAuth.data.user.id);
        if ((student.error as any)?.code === "23505") return json({ error: "STUDENT_ALREADY_REGISTERED" }, 409, origin);
        throw student.error ?? new Error("STUDENT_CREATE_FAILED");
      }
      const enrollment = await admin.from("student_enrollments").insert({ student_id: student.data.id, school_id: room.school_id, academic_year_id: room.academic_year_id, grade_id: room.grade_id, classroom_id: room.id, status: "active" });
      if (enrollment.error) throw enrollment.error;
      const cleared = await check(false, true, bucket);
      if (cleared.error) throw cleared.error;
      const session = await issueStudentSession(profileId, createdAuth.data.user.id, { pin_hash: "", pin_version: 1 }, pin);
      return json({ session, schoolCode, mustChangePin: false }, 200, origin);
    }

    // 6. Student Login (checks rate limit, scope, PIN hash, temp PIN expiry, and pin_version)
    if (action !== "login" || typeof body?.schoolCode !== "string" || typeof body?.classroomId !== "string" || !body.classroomId.trim() || typeof body?.studentCode !== "string" || typeof body?.pin !== "string") {
      return json({ error: "INVALID_REQUEST" }, 400, origin);
    }
    const { data: school } = await admin.from("schools").select("id").eq("code", body.schoolCode.trim()).maybeSingle();
    const { data: classroom } = school
      ? await admin.from("classrooms").select("id,school_id,academic_year_id,is_active").eq("id", body.classroomId.trim()).eq("school_id", school.id).eq("is_active", true).maybeSingle()
      : { data: null };
    const { data: student } = school && classroom
      ? await admin.from("students")
          .select("id,profile_id,pin_hash,pin_version,must_change_pin,temp_pin_expires_at,student_code,status,school_id,academic_year_id,classroom_id,profiles!inner(auth_user_id,school_id,role)")
          .eq("school_id", school.id).eq("student_code", body.studentCode.trim())
          .eq("academic_year_id", classroom.academic_year_id).eq("classroom_id", classroom.id).maybeSingle()
      : { data: null };
    const { data: enrollment } = student && classroom
      ? await admin.from("student_enrollments").select("school_id,academic_year_id,classroom_id,status")
          .eq("student_id", (student as any).id).eq("school_id", school?.id)
          .eq("academic_year_id", classroom.academic_year_id).eq("classroom_id", classroom.id)
          .eq("status", "active").maybeSingle()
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
      const failed = await check(true, false, bucket);
      if (failed.error) throw failed.error;
      if (!failed.data?.[0]?.allowed) return json({ error: "RATE_LIMITED", retryAfter: failed.data?.[0]?.retry_after_seconds ?? 900 }, 429, origin);
      return json({ error: "INVALID_CREDENTIALS" }, 401, origin);
    }

    const stu = student as any;
    const profile = stu.profiles;
    if (profile.role !== "student" || profile.school_id !== school?.id) {
      return json({ error: "INVALID_CREDENTIALS" }, 401, origin);
    }

    // Reject expired temporary PIN (checked AFTER valid PIN match to prevent enumeration).
    if (stu.must_change_pin && stu.temp_pin_expires_at && Date.now() > new Date(stu.temp_pin_expires_at).getTime()) {
      await admin.from("pin_reset_audit_logs").insert({
        school_id: stu.school_id,
        student_id: stu.id,
        student_code_snapshot: stu.student_code ?? "",
        action: "temp_pin_expired_login",
        actor_profile_id: stu.profile_id,
        actor_role: "student",
        temp_pin_expires_at: stu.temp_pin_expires_at,
      });
      return json({ error: "TEMP_PIN_EXPIRED" }, 401, origin);
    }

    // Server-side weak PIN enforcement (Method A):
    // If a valid login matches '1234' or any weak/predictable PIN, force PIN change
    // on the server immediately and increment pin_version to revoke all other open sessions.
    let mustChangePin = Boolean(stu.must_change_pin);
    let tempPinExpiresAt: string | null = stu.temp_pin_expires_at ?? null;
    let effectivePinVersion = Number(stu.pin_version ?? 1) || 1;
    let weakPinFlagged = false;

    if (isWeakPin(body.pin)) {
      weakPinFlagged = true;
      if (!mustChangePin) {
        effectivePinVersion += 1;
        mustChangePin = true;
        tempPinExpiresAt = null;
        const flagged = await admin.from("students").update({
          must_change_pin: true,
          temp_pin_expires_at: null,
          pin_version: effectivePinVersion,
        }).eq("id", stu.id);
        if (flagged.error) throw flagged.error;

        // Best-effort audit insert so login remains safe even if run before
        // 20261230120000_phase1_force_legacy_weak_pin_change.sql widens the CHECK constraint.
        const auditRes = await admin.from("pin_reset_audit_logs").insert({
          school_id: stu.school_id,
          student_id: stu.id,
          student_code_snapshot: stu.student_code ?? "",
          action: "weak_pin_login_flagged",
          actor_profile_id: stu.profile_id,
          actor_role: "student",
        });
        if (auditRes.error) {
          console.warn("weak_pin_login_flagged audit skipped:", auditRes.error.message);
        }
      }
    }

    const cleared = await check(false, true, bucket);
    if (cleared.error) throw cleared.error;
    const session = await issueStudentSession(stu.profile_id, profile.auth_user_id, { pin_hash: pinHash!, pin_version: effectivePinVersion }, body.pin);
    return json(
      {
        session,
        mustChangePin,
        tempPinExpiresAt,
        weakPinFlagged,
      },
      200,
      origin,
    );
  } catch (error) {
    console.error("student-pin-auth failed", error instanceof Error ? error.message : "unknown error");
    return json({ error: "AUTH_SERVICE_UNAVAILABLE" }, 500, origin);
  }
});
