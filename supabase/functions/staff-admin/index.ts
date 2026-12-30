import { createClient } from "npm:@supabase/supabase-js@2";
import { requireAdmin, requireStaff } from "../_shared/adminAuth.ts";
import { handleCorsPreflight, jsonResponse, resolveAllowedOrigin } from "../_shared/http.ts";
import {
  generateStrongTemporaryPin,
  getPinPolicyErrorMessage,
  validateStrongPin,
} from "../_shared/pinPolicy.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const admin = supabaseUrl && serviceRoleKey
  ? createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } })
  : null;

const TEMP_PIN_TTL_HOURS = 24;

async function hashPin(pin: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 210000 }, key, 256);
  const hex = (bytes: Uint8Array) => [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `pbkdf2$210000$${hex(salt)}$${hex(new Uint8Array(bits))}`;
}

/**
 * Cryptographically uniform random 6-digit temporary PIN that rejects weak/predictable patterns.
 */
function generateTemporaryPin(): string {
  return generateStrongTemporaryPin();
}

/**
 * Verify that a teacher is explicitly assigned to a student's classroom + academic year.
 * Admins always pass for students within their own school.
 */
async function canStaffManageStudent(
  staff: { role: "admin" | "teacher"; profileId: string; schoolId: string },
  student: { id: string; school_id: string; academic_year_id: string; classroom_id: string },
): Promise<boolean> {
  if (student.school_id !== staff.schoolId) return false;
  if (staff.role === "admin") return true;
  if (!admin) return false;
  const { data: teacher } = await admin.from("teachers")
    .select("id").eq("profile_id", staff.profileId).eq("school_id", staff.schoolId).maybeSingle();
  if (!teacher) return false;
  const { data: enrollment } = await admin.from("student_enrollments")
    .select("classroom_id,academic_year_id")
    .eq("student_id", student.id).eq("school_id", staff.schoolId).eq("status", "active");
  if (!enrollment?.length) return false;
  const { data: roomLinks } = await admin.from("teacher_classrooms")
    .select("classroom_id,academic_year_id").eq("teacher_id", teacher.id);
  if (!roomLinks?.length) return false;
  return enrollment.some((enr) =>
    roomLinks.some(
      (link) => link.classroom_id === enr.classroom_id && link.academic_year_id === enr.academic_year_id,
    ),
  );
}

/**
 * Immediately revoke all existing Supabase Auth sessions & invalidate JWTs via lumio_pv.
 */
async function revokeStudentSessions(authUserId: string | null, nextPinVersion: number): Promise<void> {
  if (!admin || !authUserId) return;
  const updated = await admin.auth.admin.updateUserById(authUserId, {
    password: `${crypto.randomUUID()}!aA9`,
    app_metadata: { lumio_pv: nextPinVersion },
  });
  if (updated.error) {
    console.error("staff-admin session revoke update failed", updated.error.message);
  }
}

function response(body: unknown, status: number, allowedOrigin: string | null) {
  return jsonResponse(body, status, allowedOrigin, "POST, OPTIONS");
}

Deno.serve(async (request) => {
  const origin = resolveAllowedOrigin(request.headers.get("origin"));
  if (request.method === "OPTIONS") return handleCorsPreflight(request, "POST, OPTIONS");
  if (request.method !== "POST") return response({ error: "METHOD_NOT_ALLOWED" }, 405, origin);
  if (!origin) return response({ error: "ORIGIN_FORBIDDEN" }, 403, null);
  if (!admin) return response({ error: "SERVER_CONFIGURATION_MISSING" }, 503, origin);

  let createdAuthId: string | null = null;
  let createdProfileId: string | null = null;
  let actionForError = "";
  try {
    const body = await request.json();
    const action = typeof body?.action === "string" ? body.action : "";
    actionForError = action;

    // -----------------------------------------------------------------
    // A. Staff-accessible (Teacher assigned classroom OR Admin same school)
    //    PIN reset approval / rejection / listing
    // -----------------------------------------------------------------
    if (
      action === "listPinResetRequests" ||
      action === "approvePinResetRequest" ||
      action === "rejectPinResetRequest"
    ) {
      const staff = await requireStaff(request);
      if (staff instanceof Response) return response(await staff.json(), staff.status, origin);

      if (action === "listPinResetRequests") {
        let query = admin.from("pin_reset_requests")
          .select("id,school_id,academic_year_id,classroom_id,student_id,status,requested_at,resolved_at,resolved_by_profile_id,resolution_note,students(student_code,first_name,last_name,nickname),classrooms(room_name)")
          .eq("school_id", staff.schoolId)
          .order("requested_at", { ascending: false })
          .limit(100);
        if (staff.role === "teacher") {
          const { data: teacher } = await admin.from("teachers")
            .select("id").eq("profile_id", staff.profileId).eq("school_id", staff.schoolId).maybeSingle();
          const { data: roomLinks } = teacher
            ? await admin.from("teacher_classrooms").select("classroom_id").eq("teacher_id", teacher.id)
            : { data: [] };
          const roomIds = (roomLinks ?? []).map((link) => link.classroom_id);
          if (roomIds.length === 0) return response({ ok: true, requests: [] }, 200, origin);
          query = query.in("classroom_id", roomIds);
        }
        const { data, error } = await query;
        if (error) throw error;
        return response({ ok: true, requests: data ?? [] }, 200, origin);
      }

      const requestId = typeof body?.requestId === "string" ? body.requestId.trim() : "";
      if (!requestId) return response({ error: "INVALID_REQUEST_ID" }, 400, origin);

      const { data: resetReq, error: reqErr } = await admin.from("pin_reset_requests")
        .select("id,school_id,academic_year_id,classroom_id,student_id,status")
        .eq("id", requestId).eq("school_id", staff.schoolId).maybeSingle();
      if (reqErr) throw reqErr;
      if (!resetReq || resetReq.status !== "pending") {
        return response({ error: "REQUEST_NOT_PENDING" }, 404, origin);
      }

      const { data: student, error: stuErr } = await admin.from("students")
        .select("id,profile_id,school_id,academic_year_id,classroom_id,student_code,pin_version")
        .eq("id", resetReq.student_id).eq("school_id", staff.schoolId).maybeSingle();
      if (stuErr || !student) return response({ error: "ACCOUNT_NOT_FOUND" }, 404, origin);

      const allowed = await canStaffManageStudent(staff, student);
      if (!allowed) return response({ error: "FORBIDDEN_CLASSROOM" }, 403, origin);

      const nowIso = new Date().toISOString();
      if (action === "rejectPinResetRequest") {
        const note = typeof body?.note === "string" ? body.note.trim().slice(0, 200) : null;
        await admin.from("pin_reset_requests").update({
          status: "rejected",
          resolved_at: nowIso,
          resolved_by_profile_id: staff.profileId,
          resolution_note: note,
        }).eq("id", resetReq.id);
        await admin.from("pin_reset_audit_logs").insert({
          school_id: staff.schoolId,
          student_id: student.id,
          student_code_snapshot: student.student_code,
          action: "rejected",
          actor_profile_id: staff.profileId,
          actor_role: staff.role,
        });
        return response({ ok: true }, 200, origin);
      }

      // Approve -> issue random temporary 6-digit PIN, force change on next login, revoke sessions
      const temporaryPin = generateTemporaryPin();
      const expiresAtIso = new Date(Date.now() + TEMP_PIN_TTL_HOURS * 3600 * 1000).toISOString();
      const nextPinVersion = Number(student.pin_version ?? 1) + 1;

      const { data: profile } = await admin.from("profiles")
        .select("id,auth_user_id").eq("id", student.profile_id).maybeSingle();

      const updatedStudent = await admin.from("students").update({
        pin_hash: await hashPin(temporaryPin),
        must_change_pin: true,
        temp_pin_expires_at: expiresAtIso,
        pin_version: nextPinVersion,
      }).eq("id", student.id);
      if (updatedStudent.error) throw updatedStudent.error;

      await revokeStudentSessions(profile?.auth_user_id ?? null, nextPinVersion);

      await admin.from("pin_reset_requests").update({
        status: "approved",
        resolved_at: nowIso,
        resolved_by_profile_id: staff.profileId,
      }).eq("id", resetReq.id);

      await admin.from("pin_reset_audit_logs").insert({
        school_id: staff.schoolId,
        student_id: student.id,
        student_code_snapshot: student.student_code,
        action: "approved_temp_pin",
        actor_profile_id: staff.profileId,
        actor_role: staff.role,
        temp_pin_expires_at: expiresAtIso,
      });

      return response(
        {
          ok: true,
          temporaryPin,
          expiresAt: expiresAtIso,
          studentCode: student.student_code,
        },
        200,
        origin,
      );
    }

    // -----------------------------------------------------------------
    // B. Admin-only operations (Teacher management, delete accounts, etc.)
    // -----------------------------------------------------------------
    const authorized = await requireAdmin(request);
    if (authorized instanceof Response) return response(await authorized.json(), authorized.status, origin);

    if (action === "resetTeacherPassword" || action === "resetStudentPin") {
      const isTeacher = action === "resetTeacherPassword";
      const targetId = typeof (isTeacher ? body?.teacherId : body?.studentId) === "string"
        ? (isTeacher ? body.teacherId : body.studentId).trim()
        : "";
      if (!targetId) return response({ error: "INVALID_CREDENTIAL_RESET" }, 400, origin);

      if (isTeacher) {
        const credential = body?.newPassword;
        if (typeof credential !== "string" || credential.length < 12 || credential.length > 128) {
          return response({ error: "INVALID_CREDENTIAL_RESET" }, 400, origin);
        }
        const target = await admin.from("teachers").select("profile_id").eq("id", targetId).eq("school_id", authorized.schoolId).maybeSingle();
        if (target.error) throw target.error;
        if (!target.data) return response({ error: "ACCOUNT_NOT_FOUND" }, 404, origin);
        const profile = await admin.from("profiles").select("id,auth_user_id,role,school_id").eq("id", target.data.profile_id).maybeSingle();
        if (profile.error) throw profile.error;
        if (!profile.data || profile.data.school_id !== authorized.schoolId || profile.data.role !== "teacher") {
          return response({ error: "ACCOUNT_NOT_FOUND" }, 404, origin);
        }
        if (!profile.data.auth_user_id) return response({ error: "NO_AUTH_USER" }, 400, origin);
        const updated = await admin.auth.admin.updateUserById(profile.data.auth_user_id, { password: credential });
        if (updated.error) throw updated.error;
        return response({ ok: true }, 200, origin);
      }

      // Admin student PIN reset: supports optional explicit PIN OR auto-generated random temp PIN.
      // Always sets must_change_pin = true, temp_pin_expires_at = +24h, revokes existing sessions, and writes audit log.
      const providedPin = typeof body?.newPin === "string" && body.newPin.trim() ? body.newPin.trim() : null;
      if (providedPin !== null) {
        const pinError = validateStrongPin(providedPin);
        if (pinError) {
          return response({ error: pinError, message: getPinPolicyErrorMessage(pinError) }, 400, origin);
        }
      }
      const temporaryPin = providedPin ?? generateTemporaryPin();
      const expiresAtIso = new Date(Date.now() + TEMP_PIN_TTL_HOURS * 3600 * 1000).toISOString();

      const target = await admin.from("students")
        .select("id,profile_id,student_code,pin_version")
        .eq("id", targetId).eq("school_id", authorized.schoolId).maybeSingle();
      if (target.error) throw target.error;
      if (!target.data) return response({ error: "ACCOUNT_NOT_FOUND" }, 404, origin);

      const profile = await admin.from("profiles")
        .select("id,auth_user_id,role,school_id").eq("id", target.data.profile_id).maybeSingle();
      if (profile.error) throw profile.error;
      if (!profile.data || profile.data.school_id !== authorized.schoolId || profile.data.role !== "student") {
        return response({ error: "ACCOUNT_NOT_FOUND" }, 404, origin);
      }

      const nextPinVersion = Number(target.data.pin_version ?? 1) + 1;
      const updated = await admin.from("students").update({
        pin_hash: await hashPin(temporaryPin),
        must_change_pin: true,
        temp_pin_expires_at: expiresAtIso,
        pin_version: nextPinVersion,
      }).eq("id", targetId);
      if (updated.error) throw updated.error;

      await revokeStudentSessions(profile.data.auth_user_id ?? null, nextPinVersion);

      // Mark any pending forgot-PIN requests for this student as resolved
      await admin.from("pin_reset_requests").update({
        status: "approved",
        resolved_at: new Date().toISOString(),
        resolved_by_profile_id: authorized.profileId,
        resolution_note: "ผู้ดูแลระบบรีเซ็ต PIN ให้โดยตรง",
      }).eq("student_id", targetId).eq("status", "pending");

      await admin.from("pin_reset_audit_logs").insert({
        school_id: authorized.schoolId,
        student_id: targetId,
        student_code_snapshot: target.data.student_code,
        action: "admin_manual_reset",
        actor_profile_id: authorized.profileId,
        actor_role: "admin",
        temp_pin_expires_at: expiresAtIso,
      });

      return response({ ok: true, temporaryPin, expiresAt: expiresAtIso }, 200, origin);
    }

    if (action === "deleteTeacher" || action === "deleteStudent") {
      const isTeacher = action === "deleteTeacher";
      const targetId = typeof (isTeacher ? body?.teacherId : body?.studentId) === "string"
        ? (isTeacher ? body.teacherId : body.studentId).trim()
        : "";
      if (!targetId) return response({ error: "INVALID_DELETE_TARGET" }, 400, origin);
      const target = isTeacher
        ? await admin.from("teachers").select("profile_id").eq("id", targetId).eq("school_id", authorized.schoolId).maybeSingle()
        : await admin.from("students").select("profile_id").eq("id", targetId).eq("school_id", authorized.schoolId).maybeSingle();
      if (target.error) throw target.error;
      if (!target.data) return response({ error: "ACCOUNT_NOT_FOUND" }, 404, origin);
      if (target.data.profile_id === authorized.profileId) return response({ error: "CANNOT_DELETE_SELF" }, 400, origin);
      const profile = await admin.from("profiles").select("id,auth_user_id,role,school_id").eq("id", target.data.profile_id).maybeSingle();
      if (profile.error) throw profile.error;
      if (!profile.data || profile.data.school_id !== authorized.schoolId || profile.data.role !== (isTeacher ? "teacher" : "student")) {
        return response({ error: "ACCOUNT_NOT_FOUND" }, 404, origin);
      }
      const deleted = await admin.from("profiles").delete().eq("id", profile.data.id);
      if (deleted.error) throw deleted.error;
      if (profile.data.auth_user_id) {
        const removed = await admin.auth.admin.deleteUser(profile.data.auth_user_id);
        if (removed.error) console.error("staff-admin auth delete failed", removed.error.message);
      }
      return response({ ok: true, deletedProfileId: profile.data.id }, 200, origin);
    }

    const fullName = typeof body?.fullName === "string" ? body.fullName.trim() : "";
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (fullName.length < 2 || fullName.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12 || password.length > 128) {
      return response({ error: "INVALID_TEACHER_ACCOUNT" }, 400, origin);
    }
    const gradeIds = Array.isArray(body?.assignedGradeIds) ? [...new Set(body.assignedGradeIds.filter((value: unknown) => typeof value === "string"))] as string[] : [];
    const classroomIds = Array.isArray(body?.assignedClassroomIds) ? [...new Set(body.assignedClassroomIds.filter((value: unknown) => typeof value === "string"))] as string[] : [];
    const yearsByGrade: Record<string, string> = {};
    if (gradeIds.length) {
      const result = await admin.from("grades").select("id,academic_year_id").eq("school_id", authorized.schoolId).in("id", gradeIds);
      if (result.error || result.data?.length !== gradeIds.length) return response({ error: "INVALID_ASSIGNMENT" }, 400, origin);
      for (const grade of result.data) yearsByGrade[grade.id] = grade.academic_year_id;
    }
    if (classroomIds.length) {
      const result = await admin.from("classrooms").select("id,academic_year_id,grade_id").eq("school_id", authorized.schoolId).in("id", classroomIds);
      if (result.error || result.data?.length !== classroomIds.length) return response({ error: "INVALID_ASSIGNMENT" }, 400, origin);
      for (const room of result.data) {
        if (gradeIds.length && !gradeIds.includes(room.grade_id)) return response({ error: "INVALID_ASSIGNMENT" }, 400, origin);
        if (yearsByGrade[room.grade_id] && yearsByGrade[room.grade_id] !== room.academic_year_id) return response({ error: "INVALID_ASSIGNMENT" }, 400, origin);
      }
    }

    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName } });
    if (created.error || !created.data.user) throw created.error ?? new Error("AUTH_ACCOUNT_CREATE_FAILED");
    createdAuthId = created.data.user.id;
    const profileId = crypto.randomUUID();
    createdProfileId = profileId;
    const profile = await admin.from("profiles").insert({ id: profileId, auth_user_id: createdAuthId, school_id: authorized.schoolId, role: "teacher", full_name: fullName });
    if (profile.error) throw profile.error;
    const teacherId = crypto.randomUUID();
    const teacher = await admin.from("teachers").insert({ id: teacherId, profile_id: profileId, school_id: authorized.schoolId, full_name: fullName });
    if (teacher.error) throw teacher.error;
    if (gradeIds.length) {
      const assignments = gradeIds.map((gradeId) => ({ teacher_id: teacherId, grade_id: gradeId, academic_year_id: yearsByGrade[gradeId] }));
      const assigned = await admin.from("teacher_grades").insert(assignments);
      if (assigned.error) throw assigned.error;
    }
    if (classroomIds.length) {
      const roomRows = await admin.from("classrooms").select("id,academic_year_id").in("id", classroomIds);
      if (roomRows.error) throw roomRows.error;
      const assigned = await admin.from("teacher_classrooms").insert(roomRows.data.map((room) => ({ teacher_id: teacherId, classroom_id: room.id, academic_year_id: room.academic_year_id })));
      if (assigned.error) throw assigned.error;
    }
    return response({ ok: true, profileId, teacherId }, 201, origin);
  } catch (error) {
    if (createdProfileId) await admin.from("profiles").delete().eq("id", createdProfileId);
    if (createdAuthId) await admin.auth.admin.deleteUser(createdAuthId);
    console.error("staff-admin failed", error instanceof Error ? error.message : "unknown error");
    return response(
      {
        error: actionForError.startsWith("delete")
          ? "ACCOUNT_DELETE_FAILED"
          : actionForError.startsWith("reset") || actionForError.includes("PinReset")
            ? "CREDENTIAL_RESET_FAILED"
            : "TEACHER_ACCOUNT_CREATE_FAILED",
      },
      500,
      origin,
    );
  }
});
