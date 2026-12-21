import { createClient } from "npm:@supabase/supabase-js@2";
import { requireAdmin } from "../_shared/adminAuth.ts";
import { handleCorsPreflight, jsonResponse, resolveAllowedOrigin } from "../_shared/http.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const admin = supabaseUrl && serviceRoleKey
  ? createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } })
  : null;

function response(body: unknown, status: number, allowedOrigin: string | null) {
  return jsonResponse(body, status, allowedOrigin, "POST, OPTIONS");
}

Deno.serve(async (request) => {
  const origin = resolveAllowedOrigin(request.headers.get("origin"));
  if (request.method === "OPTIONS") return handleCorsPreflight(request, "POST, OPTIONS");
  if (request.method !== "POST") return response({ error: "METHOD_NOT_ALLOWED" }, 405, origin);
  if (!origin) return response({ error: "ORIGIN_FORBIDDEN" }, 403, null);
  if (!admin) return response({ error: "SERVER_CONFIGURATION_MISSING" }, 503, origin);

  const authorized = await requireAdmin(request);
  if (authorized instanceof Response) return response(await authorized.json(), authorized.status, origin);

  let createdAuthId: string | null = null;
  let createdProfileId: string | null = null;
  try {
    const body = await request.json();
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
    return response({ error: "TEACHER_ACCOUNT_CREATE_FAILED" }, 500, origin);
  }
});
